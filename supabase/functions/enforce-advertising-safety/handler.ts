import { metaSafetySettings, verifyMetaSafety, pauseMetaCampaign } from "../_shared/meta-ads-safety.js";
import { authorizeServiceRole, authorizeWebhook, functionError, serviceClient } from "../_shared/runtime.ts";

import {GOOGLE_ADS_API_VERSION,googleAdsCustomerId,googleAdsOAuth,googleAdsReadHeaders} from "../_shared/google-ads-read.ts";
type Dependencies={authorizeServiceRole:typeof authorizeServiceRole;authorizeWebhook:typeof authorizeWebhook;createClient:typeof serviceClient;fetcher:typeof fetch;env:(name:string)=>string|undefined;now:()=>number};
const EASTERN_TIME_ZONE = "America/New_York";

type CampaignControl = {
  id: string;
  platform: "google_ads" | "meta_ads";
  external_campaign_id: string;
  external_budget_id: string | null;
  status: "active";
  daily_budget_cents: number;
  currency: string;
  time_zone: string;
  hard_daily_cap_cents: number;
  auto_pause_at: string | null;
};

function digits(value: string | undefined | null) {
  const result = String(value || "").trim();
  if (!/^[1-9]\d{0,19}$/.test(result)) throw new Error("campaign_mapping_invalid");
  return result;
}

function easternDate(now:number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: EASTERN_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
}

async function responseJson(response: Response, code: string) {
  const text = await response.text();
  if (!response.ok) throw new Error(`${code}_${response.status}`);
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

async function googleRequest(path: string, body: Record<string, unknown>, deps:Dependencies) {
  const customerId = googleAdsCustomerId(deps.env("GOOGLE_ADS_CUSTOMER_ID"));
  if(!customerId)throw Error("campaign_mapping_invalid");
  const token=await googleAdsOAuth(deps.fetcher,deps.env);if(token.ads_scope!==true)throw Error("google_ads_scope_unverified");
  const headers=googleAdsReadHeaders(deps.env,token.token);
  return responseJson(await deps.fetcher(`https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${customerId}/${path}`, {
    method:"POST",headers,body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(20000),
  }),"google_ads");
}

async function googleSpendCents(control: CampaignControl,deps:Dependencies) {
  const campaignId = digits(control.external_campaign_id);
  const data = await googleRequest("googleAds:search", {
    query: `SELECT metrics.cost_micros FROM campaign WHERE campaign.id = ${campaignId} AND segments.date = '${easternDate(deps.now())}' LIMIT 1`,
  },deps);
  if(!Array.isArray(data.results))throw Error("google_spend_unverified");
  if(!data.results.length)return 0;
  const raw=data.results[0]?.metrics?.costMicros;
  if(raw==null||!/^\d+$/.test(String(raw))||!Number.isSafeInteger(Number(raw)))throw Error("google_spend_unverified");
  return Math.round(Number(raw)/10000);
}

async function pauseGoogle(control: CampaignControl,deps:Dependencies) {
  const customerId = googleAdsCustomerId(deps.env("GOOGLE_ADS_CUSTOMER_ID"));
  const paused=await googleRequest("campaigns:mutate", { operations: [{ update: { resourceName: `customers/${customerId}/campaigns/${digits(control.external_campaign_id)}`, status: "PAUSED" }, updateMask: "status" }] },deps);
  if(paused.partialFailureError||paused.results?.[0]?.resourceName!==`customers/${customerId}/campaigns/${digits(control.external_campaign_id)}`)throw Error("google_pause_unconfirmed");
}

async function metaSpendCents(control: CampaignControl,deps:Dependencies) {
  return (await verifyMetaSafety(control,metaSafetySettings(deps.env),deps.fetcher,deps.now())).spend_cents;
}
async function pauseMeta(control: CampaignControl,deps:Dependencies) {
  await pauseMetaCampaign(control,metaSafetySettings(deps.env),deps.fetcher);
}

export async function handleAdvertisingSafety(request:Request,deps:Dependencies={authorizeServiceRole,authorizeWebhook,createClient:serviceClient,fetcher:fetch,env:(name)=>Deno.env.get(name),now:()=>Date.now()}) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!(await deps.authorizeServiceRole(request))) {
    const unauthorized = await deps.authorizeWebhook(request, "ADVERTISING_SAFETY_WEBHOOK_SECRET");
    if (unauthorized) return unauthorized;
  }

  const supabase = deps.createClient();
  const { data: config, error: configError } = await supabase.from("system_config")
    .select("master_enabled,advertising_master_enabled,advertising_safety_monitor_enabled,google_ads_write_enabled,meta_ads_write_enabled")
    .eq("id", true).single();
  if (configError||!config) return functionError("config_query_failed");
  if (!config.advertising_safety_monitor_enabled) return Response.json({ checked: false, reason: "safety_monitor_disabled" });

  const { data, error } = await supabase.from("advertising_campaign_controls").select("id,platform,external_campaign_id,external_budget_id,status,daily_budget_cents,currency,time_zone,hard_daily_cap_cents,auto_pause_at").eq("status", "active");
  if (error) return functionError("campaign_query_failed");

  const outcomes: Record<string, string> = {};
  for (const control of (data || []) as CampaignControl[]) {
    let providerPaused=false;
    try {
      const platformEnabled = control.platform === "google_ads" ? config.google_ads_write_enabled : config.meta_ads_write_enabled;
      const due = Boolean(control.auto_pause_at && new Date(control.auto_pause_at).getTime() <= deps.now());
      let spendCents: number | null = null;
      let trackingFailed = false;
      try {
        spendCents = control.platform === "google_ads" ? await googleSpendCents(control,deps) : await metaSpendCents(control,deps);
      } catch {
        trackingFailed = true;
      }
      if(!trackingFailed){try{const receipt=await supabase.from("advertising_campaign_controls").update({spend_date:easternDate(deps.now()),today_spend_cents:spendCents}).eq("id",control.id).select("id").single();if(receipt.error||!receipt.data)trackingFailed=true;}catch{trackingFailed=true;}}
      const invalidBounds=!Number.isSafeInteger(control.hard_daily_cap_cents)||control.hard_daily_cap_cents<=0||!control.auto_pause_at||!Number.isFinite(Date.parse(control.auto_pause_at));
      const mustPause = invalidBounds || !config.master_enabled || !config.advertising_master_enabled || !platformEnabled || due || trackingFailed || (spendCents!==null&&spendCents >= control.hard_daily_cap_cents);
      if (!mustPause) {
        outcomes[control.id] = "within_limits";
        continue;
      }
      if (control.platform === "google_ads") await pauseGoogle(control,deps); else await pauseMeta(control,deps);
      providerPaused=true;
      const pauseReceipt=await supabase.from("advertising_campaign_controls").update({ status: "paused", auto_pause_at: null, provider_updated_at: new Date().toISOString(), last_error: trackingFailed ? "tracking_failed_fail_safe_pause" : null }).eq("id", control.id).select("id").single();
      if(pauseReceipt.error||!pauseReceipt.data){outcomes[control.id]="pause_confirmed_receipt_failed";continue;}
      outcomes[control.id] = invalidBounds ? "paused_invalid_safety_bounds" : trackingFailed ? "paused_tracking_failed" : due ? "paused_end_of_day" : (spendCents!==null&&spendCents >= control.hard_daily_cap_cents) ? "paused_daily_cap" : "paused_master_switch";
    } catch (failure) {
      const message=failure instanceof Error&&/^[a-z0-9_]+$/i.test(failure.message)?failure.message:"advertising_safety_operation_failed";
      let errorRecorded=false;
      try {const saved=await supabase.from("advertising_campaign_controls").update({last_error:message}).eq("id",control.id).select("id").single();errorRecorded=!saved.error&&Boolean(saved.data);}catch{/* Report the receipt failure in the response. */}
      outcomes[control.id]=providerPaused?"pause_confirmed_receipt_failed":errorRecorded?"pause_failed":"pause_failed_error_record_failed";
    }
  }

  return Response.json({ checked: true, outcomes },{status:Object.values(outcomes).some(v=>v.includes("failed")&&!v.startsWith("paused_"))?503:200});
}

