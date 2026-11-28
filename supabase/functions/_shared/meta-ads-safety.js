// Portable, server-side Meta safeguards shared by Website actions and the safety worker.
// No globals or credentials are read here; callers supply their existing configuration.
export class MetaSafetyError extends Error {
  constructor(code) { super(code); this.code = code; }
}
function fail(code) { throw new MetaSafetyError(code); }
function id(value) {
  const raw = String(value ?? "");
  if (!/^[1-9]\d{0,19}$/.test(raw)) fail("meta_mapping_invalid");
  return raw;
}
export function metaSafetySettings(env) {
  const token = env("META_MARKETING_ACCESS_TOKEN");
  const version = env("META_GRAPH_API_VERSION");
  if (!token || !/^v\d+\.\d+$/.test(version || "")) fail("meta_credentials_missing");
  return { token, version, account: id(String(env("META_AD_ACCOUNT_ID") || "").replace(/^act_/, "")) };
}
async function request(config, path, params, fetcher, write = false) {
  const query = new URLSearchParams(params);
  const response = await fetcher(`https://graph.facebook.com/${config.version}/${path}${write ? "" : `?${query}`}`, {
    method: write ? "POST" : "GET", redirect: "error",
    headers: { authorization: `Bearer ${config.token}`, ...(write ? {"content-type":"application/x-www-form-urlencoded"} : {}) },
    ...(write ? {body:query} : {}), signal: AbortSignal.timeout(20000),
  });
  let data;
  try { data = await response.json(); } catch { fail("meta_response_unverified"); }
  if (!response.ok || !data || typeof data !== "object" || data.error) fail("meta_request_failed");
  return data;
}
async function ownedCampaign(control, config, fetcher) {
  const campaign = id(control.external_campaign_id);
  const data = await request(config,campaign,{fields:"id,account_id,status,daily_budget,lifetime_budget"},fetcher);
  if (String(data.id) !== campaign || String(data.account_id) !== config.account) fail("meta_campaign_ownership_unverified");
  return data;
}
function moneyCents(value) {
  const raw = String(value ?? "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) fail("meta_spend_unverified");
  const [whole, fraction = ""] = raw.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2,"0"));
  if (!Number.isSafeInteger(result)) fail("meta_spend_unverified");
  return result;
}

export async function verifyMetaSafety(control, config, fetcher, now = Date.now(), activation = false) {
  const campaignId = id(control.external_campaign_id), adsetId = id(control.external_budget_id);
  const stop = Date.parse(control.auto_pause_at);
  if (control.currency !== "USD" || control.time_zone !== "America/New_York"
    || !Number.isSafeInteger(control.daily_budget_cents) || control.daily_budget_cents <= 0
    || !Number.isSafeInteger(control.hard_daily_cap_cents) || control.hard_daily_cap_cents < control.daily_budget_cents
    || !Number.isFinite(stop) || stop <= now || stop - now > 24 * 60 * 60 * 1000) fail("meta_safety_bounds_invalid");
  const account = await request(config,`act_${config.account}`,{fields:"id,account_id,account_status,currency,timezone_name"},fetcher);
  if (account.id !== `act_${config.account}` || String(account.account_id) !== config.account
    || Number(account.account_status) !== 1 || account.currency !== control.currency || account.timezone_name !== control.time_zone) fail("meta_account_settings_unverified");
  const campaign = await ownedCampaign(control,config,fetcher);
  if (campaign.status !== (activation ? "PAUSED" : "ACTIVE")
    || ![undefined,null,"0",0].includes(campaign.daily_budget) || ![undefined,null,"0",0].includes(campaign.lifetime_budget)) fail("meta_campaign_budget_unsupported");
  const sets = await request(config,`${campaignId}/adsets`,{fields:"id,account_id,campaign_id,status,daily_budget,lifetime_budget,end_time",limit:"2"},fetcher);
  const adset = sets.data?.[0];
  if (!Array.isArray(sets.data) || sets.data.length !== 1 || sets.paging?.next
    || String(adset?.id) !== adsetId || String(adset.account_id) !== config.account || String(adset.campaign_id) !== campaignId
    || adset.status !== "ACTIVE" || String(adset.daily_budget) !== String(control.daily_budget_cents)
    || ![undefined,null,"0",0].includes(adset.lifetime_budget)
    || !Number.isFinite(Date.parse(adset.end_time)) || Date.parse(adset.end_time) <= now || Date.parse(adset.end_time) > stop) fail("meta_adset_budget_or_stop_unverified");
  const insights = await request(config,`${campaignId}/insights`,{date_preset:"today",fields:"spend",limit:"1"},fetcher);
  if (!Array.isArray(insights.data) || insights.data.length > 1 || insights.paging?.next) fail("meta_spend_unverified");
  const spend = insights.data.length ? moneyCents(insights.data[0]?.spend) : 0;
  if (activation && spend >= control.hard_daily_cap_cents) fail("meta_daily_cap_reached");
  return { spend_cents:spend, campaign_id:campaignId, adset_id:adsetId, native_end_time:adset.end_time };
}

async function setAndConfirm(control, config, status, fetcher) {
  const campaign = id(control.external_campaign_id);
  const receipt = await request(config,campaign,{status},fetcher,true);
  if (receipt.success !== true) fail("meta_status_unconfirmed");
  const actual = await ownedCampaign(control,config,fetcher);
  if (actual.status !== status) fail("meta_status_unconfirmed");
}
export async function pauseMetaCampaign(control, config, fetcher) {
  // Ownership is required even for a pause; unsafe currency/budget settings must not prevent stopping an owned campaign.
  await ownedCampaign(control,config,fetcher);
  await setAndConfirm(control,config,"PAUSED",fetcher);
}
export async function activateMetaCampaign(control, config, fetcher, now = Date.now()) {
  const proof = await verifyMetaSafety(control,config,fetcher,now,true);
  try { await setAndConfirm(control,config,"ACTIVE",fetcher); }
  catch (failure) {
    try { await pauseMetaCampaign(control,config,fetcher); }
    catch { fail("meta_recovery_unconfirmed"); }
    throw failure;
  }
  return proof;
}
