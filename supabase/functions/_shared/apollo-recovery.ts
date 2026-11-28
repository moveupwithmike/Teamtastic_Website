import { errorText } from "./runtime.ts";
export async function recoverApolloResults(db: any, kind: "discovery" | "enrichment") {
  const { data, error } = await db.from("apollo_provider_attempts").select("run_id").eq("kind",kind).eq("status","accepted").order("created_at").limit(25);
  if(error) throw error;
  let recovered=0;
  for(const row of data || []) {
    const result=await db.rpc("finalize_apollo_provider_result",{p_run_id:row.run_id});
    if(result.error) throw result.error;
    if(!result.data) throw Error("Apollo recovery was not confirmed");
    recovered++;
  }
  return recovered;
}
export async function saveApolloResult(db:any,runId:string,response:unknown[]) {
  const receipt=await db.rpc("record_apollo_provider_result",{p_run_id:runId,p_response:response});
  if(receipt.error) throw receipt.error;
  const result=await db.rpc("finalize_apollo_provider_result",{p_run_id:runId});
  if(result.error) throw result.error;
  if(!result.data) throw Error("Apollo completion was not confirmed");
  return result.data;
}
export async function failApolloAttempt(db:any,runId:string,error:unknown,uncertain:boolean) {
  const saved=await db.rpc("fail_apollo_provider_attempt",{p_run_id:runId,p_error:errorText(error).slice(0,2000),p_uncertain:uncertain});
  if(saved.error) console.error("Apollo failure-state save failed",runId);
}

export async function completeApolloFollowons(db:any,kind:"discovery"|"enrichment",campaignId:string|null) {
  if(!campaignId)return;
  const {data,error}=await db.from("apollo_provider_attempts").select("run_id").eq("kind",kind).eq("campaign_id",campaignId).eq("status","recorded").eq("followon_pending",true).order("created_at").limit(25);
  if(error)throw error;
  for(const row of data||[]) {
    const advanced=await db.rpc("advance_campaign_research",{p_stage:kind==="discovery"?"enrich":"draft"});if(advanced.error)throw advanced.error;
    const ack=await db.rpc("finish_apollo_followon",{p_run_id:row.run_id});if(ack.error)throw ack.error;
  }
}
