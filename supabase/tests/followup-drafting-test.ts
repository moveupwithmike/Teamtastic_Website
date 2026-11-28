import { handleFollowupDraftRequest } from "../functions/draft-sequence-followups/handler.ts";
function assert(v: unknown, m: string): asserts v { if (!v) throw Error(m); }
for (const scenario of ["draft", "final_draft", "step_error", "missing_step", "outstanding_error", "suppression_error", "reply_error", "suppressed", "replied", "stop_error", "draft_error", "off"]) {
  Deno.test(`follow-up drafting: ${scenario}`, async () => {
    const writes: Array<{ table: string; value: any }> = [];
    const client = { from(table: string) {
      let write: any; const q: any = {};
      for (const method of ["select","eq","lte","in","limit","maybeSingle","single"]) q[method]=()=>q;
      for (const method of ["update","insert","upsert"]) q[method]=(value:any)=>{write=value; writes.push({table,value}); return q;};
      q.then=(resolve:any)=>{
        let data: any=null, error: any=null;
        if (table === "system_config") data={master_enabled:true,prospecting_enabled:scenario!=="off",sequence_followups_enabled:true,active_sales_campaign_id:"campaign",prospecting_postal_address:"QA address"};
        if (table === "sequence_enrollments" && !write) data=[{id:"enrollment",sequence_id:"sequence",current_step:scenario==="final_draft"?2:1,prospect_id:"prospect",prospects:{id:"prospect",email_normalized:"qa@example.invalid",metadata:{campaign_id:"campaign"},status:"contacted"}}];
        if (table === "outreach_drafts") {data=write?{id:"draft"}:[];if(scenario===(write?"draft_error":"outstanding_error")) error={message:"read/write failed"};}
        if (table === "suppression_list") {if(["suppressed","stop_error"].includes(scenario))data={id:"suppression"};if(scenario==="suppression_error") error={message:"read failed"};}
        if (table === "messages") {data=scenario==="replied"?[{id:"reply"}]:[];if(scenario==="reply_error")error={message:"read failed"};}
        if (table === "sequence_steps") {data=scenario==="missing_step"?null:{id:"step",subject_template:"QA",body_template:"QA"};if(scenario==="step_error")error={message:"read failed"};}
        if (table === "sequence_enrollments" && write && scenario==="stop_error") error={message:"write failed"};
        return Promise.resolve(resolve({data,error}));
      };return q;
    }};
    let response: Response | null = null, threw = false;
    try { response=await handleFollowupDraftRequest(new Request("https://example.invalid/qa"), {authorize:()=>Promise.resolve(null),createClient:()=>client} as never); } catch {threw=true;}
    if (scenario==="draft_error") {assert(threw,"failed draft must not report success");return;}
    assert(response,"handler response required");
    const errors=["step_error","outstanding_error","suppression_error","reply_error","stop_error"];
    assert(response.status === (errors.includes(scenario)?500:200),"error must fail closed");
    const enrollmentWrites=writes.filter(w=>w.table==="sequence_enrollments");
    if(["suppressed","replied","stop_error"].includes(scenario)) assert(enrollmentWrites.length===1 && !('current_step' in enrollmentWrites[0].value),"only stop the sequence");
    else assert(enrollmentWrites.length===0,"drafting or failed reads must never advance/complete a sequence");
    const draftWrites=writes.filter(w=>w.table==="outreach_drafts");
    assert(draftWrites.length === (["draft","final_draft"].includes(scenario)?1:0),"only eligible records produce a review draft");
  });
}
