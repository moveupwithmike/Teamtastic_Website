import { authorizeWebhook, functionError, serviceClient } from "../_shared/runtime.ts";
import { PLATFORM_SYNCERS, snapshotDate } from "../_shared/marketing-performance.ts";

type Dependencies = {
  authorize: typeof authorizeWebhook;
  createClient: typeof serviceClient;
  syncers: typeof PLATFORM_SYNCERS;
  now: () => Date;
};
export async function handleMarketingSync(request: Request, deps: Dependencies = {
  authorize: authorizeWebhook, createClient: serviceClient, syncers: PLATFORM_SYNCERS, now: () => new Date(),
}) {
  const unauthorized = await deps.authorize(request, "MARKETING_PERFORMANCE_SYNC_WEBHOOK_SECRET");
  if (unauthorized) return unauthorized;
  const db = deps.createClient();
  const {data: config,error} = await db.from("system_config").select("master_enabled,marketing_reporting_sync_enabled").eq("id",true).single();
  if(error || !config) return functionError("config_query_failed");
  if(!config.master_enabled || !config.marketing_reporting_sync_enabled) return Response.json({synced:false,skipped:true,reason:"marketing_sync_disabled"});
  const date=snapshotDate();
  const results: Record<string,string>={};
  for(const {platform,sync} of deps.syncers){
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
