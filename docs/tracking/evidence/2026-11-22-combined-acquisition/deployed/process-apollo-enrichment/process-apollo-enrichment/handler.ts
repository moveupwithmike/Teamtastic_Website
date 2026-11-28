import { authorizeWebhook, functionError, serviceClient } from "../_shared/runtime.ts";
import { completeApolloFollowons, failApolloAttempt, recoverApolloResults, saveApolloResult } from "../_shared/apollo-recovery.ts";

// Store only the work-contact fields used by the finalizer. Never request phones
// or personal email, and never repeat an uncertain paid request automatically.
function contactSnapshot(person:any) {
  const fields=["id","email","email_status","first_name","last_name","name","title","linkedin_url"];
  const result:any={};for(const field of fields)if(person?.[field]!=null)result[field]=String(person[field]).slice(0,1000);
  const org:any={};for(const field of ["id","primary_domain","website_url","name","industry","estimated_num_employees","city","state","country","linkedin_url"])if(person?.organization?.[field]!=null)org[field]=String(person.organization[field]).slice(0,1000);
  result.organization=org;return result;
}
export async function handleApolloEnrichment(request:Request,dependencies={authorize:authorizeWebhook,createClient:serviceClient,fetcher:fetch}) {
  const unauthorized=await dependencies.authorize(request,"APOLLO_ENRICHMENT_WEBHOOK_SECRET");if(unauthorized)return unauthorized;
  const db=dependencies.createClient();let recovered=0;
  try{recovered=await recoverApolloResults(db,"enrichment");}catch{return functionError("apollo_result_recovery_failed");}
  const {data:config,error}=await db.from("system_config").select("master_enabled,active_sales_campaign_id,phase3_enrichment_enabled").eq("id",true).single();
  if(error||!config)return functionError("config_query_failed");
  if(!config.master_enabled||!config.phase3_enrichment_enabled)return Response.json({processed:0,recovered,skipped:true,reason:"apollo_enrichment_disabled",send_enabled:false});
  try { await completeApolloFollowons(db,"enrichment",config.active_sales_campaign_id); } catch { return functionError("apollo_followon_failed"); }
  const apiKey=Deno.env.get("APOLLO_API_KEY");if(!apiKey)return Response.json({processed:0,recovered,skipped:true,reason:"apollo_key_missing",send_enabled:false});
  const {data:run,error:runError}=await db.from("source_runs").insert({run_type:"apollo_enrichment",provider:"apollo",status:"started",decision:{enrichment_worker:true,send_enabled:false}}).select("id").single();
  if(runError||!run)return functionError("source_run_creation_failed");
  let providerStarted=false;
  try {
    const {data:claim,error}=await db.rpc("begin_apollo_provider_attempt",{p_run_id:run.id,p_kind:"enrichment"});if(error)throw error;
    if(!claim?.allowed){const saved=await db.from("source_runs").update({status:"skipped",completed_at:new Date().toISOString(),decision:{reason:claim?.reason,send_enabled:false}}).eq("id",run.id).select("id").single();if(saved.error||!saved.data)throw Error("Skip receipt save failed");return Response.json({processed:0,recovered,skipped:true,reason:claim?.reason,send_enabled:false});}
    const candidates=claim.requests.map((r:any)=>Array.isArray(r.apollo_candidates)?r.apollo_candidates[0]:r.apollo_candidates);
    if(!candidates.length||candidates.length>5||candidates.some((c:any)=>!c?.apollo_person_id))throw Error("Invalid bounded enrichment claim");
    const url=new URL("https://api.apollo.io/api/v1/people/bulk_match");url.searchParams.set("reveal_personal_emails","false");url.searchParams.set("reveal_phone_number","false");
    providerStarted=true;
    const response=await dependencies.fetcher(url,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Cache-Control":"no-cache","x-api-key":apiKey},body:JSON.stringify({details:candidates.map((c:any)=>({id:c.apollo_person_id}))}),signal:AbortSignal.timeout(25_000)});
    if(!response.ok)throw Error(`Apollo enrichment ${response.status}`);
    const payload=await response.json();const matches=Array.isArray(payload?.matches)?payload.matches:Array.isArray(payload?.people)?payload.people:null;if(!matches)throw Error("Invalid Apollo enrichment response");
    const ids=new Set(candidates.map((c:any)=>String(c.apollo_person_id)));
    const result=await saveApolloResult(db,run.id,matches.filter((p:any)=>ids.has(String(p?.id))).map(contactSnapshot));
    await completeApolloFollowons(db,"enrichment",config.active_sales_campaign_id);
    return Response.json({...result,recovered,send_enabled:false});
  }catch(error){await failApolloAttempt(db,run.id,error,providerStarted);return functionError("apollo_enrichment_failed");}
}
