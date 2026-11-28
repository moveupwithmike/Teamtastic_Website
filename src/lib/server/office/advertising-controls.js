import "server-only";
import { MetaSafetyError, metaSafetySettings, activateMetaCampaign, pauseMetaCampaign } from "../../../../supabase/functions/_shared/meta-ads-safety.js";

const GOOGLE_ADS_API_VERSION = "v25";

export class AdvertisingControlError extends Error {
  constructor(code, status = 503) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function googleCustomerId(value) {
  const raw = String(value || "").trim();
  if (!/^(?:\d{10}|\d{3}-\d{3}-\d{4})$/.test(raw)) throw new AdvertisingControlError("ad_campaign_mapping_invalid", 409);
  return raw.replaceAll("-", "");
}

function googleResourceId(value) {
  const raw = String(value || "").trim();
  if (!/^[1-9]\d{0,19}$/.test(raw)) throw new AdvertisingControlError("ad_campaign_mapping_invalid", 409);
  return raw;
}

async function providerJson(response, errorCode) {
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* Provider returned a non-JSON error. */ }
  if (!response.ok) {
    console.error("Advertising provider request failed", { code: errorCode, status: response.status });
    throw new AdvertisingControlError(errorCode, response.status >= 500 ? 503 : 409);
  }
  return data;
}

async function googleAccessToken(fetchImpl) {
  const clientId = process.env.GOOGLE_MARKETING_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_MARKETING_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_MARKETING_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) throw new AdvertisingControlError("google_ads_write_not_configured", 409);
  const response = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await providerJson(response, "google_ads_token_failed");
  if (!data.access_token) throw new AdvertisingControlError("google_ads_token_failed");
  if (typeof data.scope !== "string" || !data.scope.split(/\s+/).includes("https://www.googleapis.com/auth/adwords")) {
    throw new AdvertisingControlError("google_ads_authorization_scope_missing", 409);
  }
  return data.access_token;
}

async function googleRequest(path, body, fetchImpl) {
  const customerId = googleCustomerId(process.env.GOOGLE_ADS_CUSTOMER_ID);
  const managerId = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID ? googleCustomerId(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID) : null;
  const accessToken = await googleAccessToken(fetchImpl);
  const headers = { authorization: `Bearer ${accessToken}`, "content-type": "application/json" };
  if (managerId) headers["login-customer-id"] = managerId;
  const response = await fetchImpl(`https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${customerId}/${path}`, {
    method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
  });
  return providerJson(response, "google_ads_change_failed");
}

function requireConfirmedGoogleMutation(data, resource) {
  if (data.partialFailureError || data.results?.length !== 1 || data.results[0]?.resourceName !== resource) {
    throw new AdvertisingControlError("ad_provider_receipt_unconfirmed", 503);
  }
}

async function requireGoogleActivationPreflight(control, customerId, campaignId, budgetId, fetchImpl) {
  if (control.currency !== "USD" || control.time_zone !== "America/New_York"
    || !Number.isSafeInteger(control.daily_budget_cents) || control.daily_budget_cents <= 0
    || !Number.isSafeInteger(control.hard_daily_cap_cents) || control.hard_daily_cap_cents < control.daily_budget_cents) {
    throw new AdvertisingControlError("ad_safety_bounds_invalid", 409);
  }
  const data = await googleRequest("googleAds:search", {query:
    `SELECT customer.id, customer.currency_code, customer.time_zone, campaign.id, campaign.status, campaign.campaign_budget, campaign_budget.id, campaign_budget.amount_micros, campaign_budget.explicitly_shared, campaign_budget.reference_count, metrics.cost_micros FROM campaign WHERE campaign.id = ${campaignId} AND segments.date DURING TODAY`}, fetchImpl);
  const row = data.results?.[0];
  if (data.nextPageToken || data.results?.length !== 1 || String(row?.customer?.id) !== customerId
    || String(row?.campaign?.id) !== campaignId || row.campaign.status !== "PAUSED"
    || row.campaign.campaignBudget !== `customers/${customerId}/campaignBudgets/${budgetId}`
    || String(row.campaignBudget?.id) !== budgetId
    || row.campaignBudget.explicitlyShared !== false || String(row.campaignBudget.referenceCount) !== "1"
    || row.customer.currencyCode !== control.currency || row.customer.timeZone !== control.time_zone
    || String(row.campaignBudget.amountMicros) !== String(control.daily_budget_cents * 10000)) {
    throw new AdvertisingControlError("ad_campaign_preflight_failed", 409);
  }
  const spend = String(row.metrics?.costMicros ?? "");
  if (!/^\d+$/.test(spend) || !Number.isSafeInteger(Number(spend)) || Number(spend) >= control.hard_daily_cap_cents * 10000) {
    throw new AdvertisingControlError("ad_spend_unverified_or_cap_reached", 409);
  }
}

async function changeGoogle(control, desiredStatus, fetchImpl) {
  const customerId = googleCustomerId(process.env.GOOGLE_ADS_CUSTOMER_ID);
  const campaignId = googleResourceId(control.external_campaign_id);
  if (desiredStatus === "active") {
    const budgetId = googleResourceId(control.external_budget_id);
    await requireGoogleActivationPreflight(control, customerId, campaignId, budgetId, fetchImpl);
    const resource = `customers/${customerId}/campaignBudgets/${budgetId}`;
    requireConfirmedGoogleMutation(await googleRequest("campaignBudgets:mutate", {
      operations: [{ update: { resourceName: resource, amountMicros: String(control.daily_budget_cents * 10_000) }, updateMask: "amountMicros" }],
    }, fetchImpl), resource);
  }
  const resource = `customers/${customerId}/campaigns/${campaignId}`;
  const operations = [{ update: { resourceName: resource, status: desiredStatus === "active" ? "ENABLED" : "PAUSED" }, updateMask: "status" }];
  try {
    requireConfirmedGoogleMutation(await googleRequest("campaigns:mutate", {operations}, fetchImpl), resource);
  } catch (error) {
    if (desiredStatus === "active") {
      try {
        requireConfirmedGoogleMutation(await googleRequest("campaigns:mutate", {operations:[{update:{resourceName:resource,status:"PAUSED"},updateMask:"status"}]},fetchImpl),resource);
      } catch { throw new AdvertisingControlError("ad_recovery_unconfirmed",503); }
    }
    throw error;
  }
  return { platform: "google_ads", campaign_id: campaignId, status: desiredStatus };
}

async function changeMeta(control, desiredStatus, fetchImpl) {
  try {
    const config = metaSafetySettings(name => process.env[name]);
    const proof = desiredStatus === "active" ? await activateMetaCampaign(control,config,fetchImpl) : null;
    if (desiredStatus === "paused") await pauseMetaCampaign(control,config,fetchImpl);
    return {platform:"meta_ads",campaign_id:String(control.external_campaign_id),status:desiredStatus,...(proof ? {safety_proof:proof} : {})};
  } catch (failure) {
    const code = failure instanceof MetaSafetyError ? failure.code : "meta_ads_change_failed";
    throw new AdvertisingControlError(code, /unconfirmed|request_failed|response_unverified/.test(code) ? 503 : 409);
  }
}

export async function changeAdvertisingCampaignStatus(control, desiredStatus, fetchImpl = fetch) {
  if (!control || !["active", "paused"].includes(desiredStatus)) throw new AdvertisingControlError("ad_campaign_change_invalid", 409);
  if (control.platform === "google_ads") return changeGoogle(control, desiredStatus, fetchImpl);
  if (control.platform === "meta_ads") return changeMeta(control, desiredStatus, fetchImpl);
  throw new AdvertisingControlError("ad_platform_not_supported", 409);
}

// Read-only service RPC; no operating switch can substitute for a recent run.
export async function requireAdvertisingSafetyReadiness(db) {
  let result;
  try { result = await db.rpc("website_advertising_safety_readiness"); }
  catch { throw new AdvertisingControlError("ad_safety_readiness_unavailable", 503); }
  if (result?.error) throw new AdvertisingControlError("ad_safety_readiness_unavailable", 503);
  const checkedAt = Date.parse(result?.data?.checked_at);
  if (result?.data?.ready !== true || !Number.isFinite(checkedAt) || checkedAt > Date.now() || Date.now() - checkedAt > 8 * 60_000) {
    throw new AdvertisingControlError("ad_safety_schedule_not_ready", 409);
  }
}
