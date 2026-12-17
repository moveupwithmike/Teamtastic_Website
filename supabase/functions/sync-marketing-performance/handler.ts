import { authorizeWebhook, functionError, serviceClient } from "../_shared/runtime.ts";
import { PLATFORM_SYNCERS, snapshotDate } from "../_shared/marketing-performance.ts";

type Dependencies = {
  authorize: typeof authorizeWebhook;
  createClient: typeof serviceClient;
  syncers: typeof PLATFORM_SYNCERS;
  now: () => Date;
};
// Empty bodies and {} preserve the existing scheduled all-provider read.
// A manual recovery read can narrow to Google Ads only, never expand scope.
async function requestedProviders(request: Request): Promise<null | ["google_ads"]> {
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1024) { await reader.cancel(); throw Error("invalid_report_request"); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const text = new TextDecoder("utf-8", {fatal:true}).decode(bytes).trim();
  const body = text ? JSON.parse(text) : {};
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => key !== "providers")) throw Error("invalid_report_request");
  if (!Object.hasOwn(body, "providers")) return null;
  if (!Array.isArray(body.providers) || body.providers.length !== 1 || body.providers[0] !== "google_ads") throw Error("invalid_report_request");
  return ["google_ads"];
}
export async function handleMarketingSync(request: Request, deps: Dependencies = {
  authorize: authorizeWebhook, createClient: serviceClient, syncers: PLATFORM_SYNCERS, now: () => new Date(),
}) {
  const unauthorized = await deps.authorize(request, "MARKETING_PERFORMANCE_SYNC_WEBHOOK_SECRET");
  if (unauthorized) return unauthorized;
  let providers: null | ["google_ads"];
  try { providers = await requestedProviders(request); }
  catch { return Response.json({synced:false,error:"invalid_report_request"},{status:400}); }
  // Fail closed if the requested adapter is absent or duplicated.
  const syncers = providers ? deps.syncers.filter(({platform}) => platform === "google_ads") : deps.syncers;
  if (providers && syncers.length !== 1) return Response.json({synced:false,error:"report_provider_unavailable"},{status:503});
  const db = deps.createClient();
  const {data: config,error} = await db.from("system_config").select("master_enabled,marketing_reporting_sync_enabled").eq("id",true).single();
  if(error || !config) return functionError("config_query_failed");
  if(!config.master_enabled || !config.marketing_reporting_sync_enabled) return Response.json({synced:false,skipped:true,reason:"marketing_sync_disabled"});
  const date=snapshotDate();
  const results: Record<string,string>={};
  for(const {platform,sync} of syncers){
    // The dedicated Website Search Console collector owns its richer page/query snapshot.
    if(platform === "google_search_console"){results[platform]="dedicated_collector";continue;}
    let metrics;
    try { metrics=await sync(); }
    catch (failure) {
      const code=/^([a-z0-9_]+)(?::|$)/.exec(failure instanceof Error ? failure.message : "")?.[1] || "provider_report_failed";
      const receipt=await Promise.resolve(db.from("marketing_performance_snapshots").upsert({platform,snapshot_date:date,metrics:{},fetched_at:deps.now().toISOString(),error:code},{onConflict:"platform,snapshot_date"}).select("id").single()).catch(()=>({data:null,error:true}));
      results[platform]=receipt.error || !receipt.data ? "failure_receipt_failed" : "provider_failed";
      continue;
    }
    if(metrics===null){results[platform]="not_connected";continue;}
    try {
      const receipt=await db.from("marketing_performance_snapshots").upsert({platform,snapshot_date:date,metrics,fetched_at:deps.now().toISOString(),error:null},{onConflict:"platform,snapshot_date"}).select("id").single();
      results[platform]=receipt.error || !receipt.data ? "save_failed" : "synced";
    } catch { results[platform]="save_failed"; }
  }
  const failed=Object.values(results).some(v=>v.includes("failed"));
  const synced=Object.values(results).some(v=>v==="synced") && !failed;
  return Response.json({synced,snapshot_date:date,results},{status:failed?503:200});
}
