import { withCoordinatedHandoff, HandoffDeniedError } from "../functions/_shared/marketing-handoff.ts";
import { deliverMarketingEmail } from "../functions/_shared/marketing-delivery.ts";
import { handleOutreachRequest } from "../functions/send-approved-outreach/handler.ts";
function assert(v: unknown,m:string): asserts v { if(!v)throw Error(m); }
for(const scenario of ["normal","denied","unverified","identity_lost","aborted","provider_error","commit_error","factory_error"]){
  Deno.test(`coordinated handoff contract: ${scenario}`,async()=>{
    const order:string[]=[];const controller=new AbortController();let calls=0,error:unknown;
    const factory=async()=>{if(scenario==="factory_error")throw Error("No adapter");return {
      signal:controller.signal,begin:async()=>{order.push("begin");},
      authorize:async()=>{order.push("authorize");if(scenario==="aborted")controller.abort();return {allowed:!["denied","unverified"].includes(scenario),no_handoff:scenario==="denied"};},
      verifyIdentity:async()=>{order.push("verify");return scenario!=="identity_lost";},
      commit:async()=>{order.push("commit");if(scenario==="commit_error")throw Error("Commit response lost");},
      rollback:async()=>{order.push("rollback");},close:async()=>{order.push("close");},
    };};
    try{await withCoordinatedHandoff(factory,"fictional","fictional-token",{to:"fictional@example.invalid",subject:"QA"},async signal=>{calls++;assert(!signal.aborted,"known lost connection cannot invoke provider");order.push("provider");if(scenario==="provider_error")throw Error("Ambiguous transport");return Response.json({id:"fictional"});});}catch(e){error=e;}
    assert(calls===(["normal","provider_error","commit_error"].includes(scenario)?1:0),"only verified live transaction invokes transport");
    assert((error instanceof HandoffDeniedError)===(scenario==="denied"),"only proved no-handoff denial is retryable");
    if(scenario==="normal")assert(order.join(",")==="begin,authorize,verify,provider,commit,close","transaction spans provider call");
    else assert(error,"failure must be visible and never retried");
    if(scenario!=="factory_error")assert(order.at(-1)==="close","owned session always closed");
  });
}
Deno.test("unconfigured coordinated prospecting fails closed before authorization and provider",async()=>{
  let calls=0;const names:string[]=[];
  const db={from(){throw Error("Unexpected table read");},rpc(name:string){names.push(name);return Promise.resolve({data:name==="begin_marketing_email_attempt"?{allowed:true,attempt_id:"fictional"}:name==="reserve_email_send"?{allowed:true}:{},error:null});}};
  const r=await deliverMarketingEmail(db,"fictional",null,{messageType:"prospecting",recipient:"fictional@example.invalid",to:"fictional@example.invalid",from:"qa@example.invalid",subject:"QA",text:"QA",apiKey:"fictional-key",idempotencyKey:"approved-outreach/fictional",fetcher:()=>{calls++;return Promise.resolve(Response.json({id:"wrong"}));}});
  assert(!calls&&r.blocked&&!r.recorded,"no adapter means no dispatch capability");
  assert(!names.includes("prepare_marketing_email_handoff"),"do not allocate a token without an adapter");
});
Deno.test("receipt body is consumed before closing the connection-bound signal",async()=>{
  const c=new AbortController();let read=false,committed=false;
  const session={signal:c.signal,begin:async()=>{},authorize:async()=>({allowed:true}),verifyIdentity:async()=>true,
    commit:async()=>{assert(read,"receipt body must be available before commit");committed=true;},rollback:async()=>{},close:async()=>{c.abort();}};
  const response=await withCoordinatedHandoff(async()=>session,"fictional","token",{to:"qa@example.invalid",subject:"QA"},async signal=>new Response(new ReadableStream({
    start(controller){signal.addEventListener("abort",()=>{try{controller.error(Error("Connection closed"));}catch{/* already drained */}});},
    pull(controller){read=true;controller.enqueue(new TextEncoder().encode('{"id":"fictional"}'));controller.close();},
  })));
  assert(committed&&(await response.json()).id==="fictional","receipt survives planned session close");
});
Deno.test("oversized provider body holds rather than consuming unbounded resources",async()=>{
  let committed=false,error:unknown;
  const session={signal:new AbortController().signal,begin:async()=>{},authorize:async()=>({allowed:true}),verifyIdentity:async()=>true,
    commit:async()=>{committed=true;},rollback:async()=>{},close:async()=>{}};
  try{await withCoordinatedHandoff(async()=>session,"fictional","token",{to:"qa@example.invalid",subject:"QA"},async()=>new Response(new Uint8Array(65537)));}catch(e){error=e;}
  assert(error&&!committed,"oversized response must not be reported as committed acceptance or retried");
});
Deno.test("outreach worker requires an explicitly configured coordinator before claiming drafts",async()=>{
  let rpcs=0;
  const db={from(table:string){const q:any={};for(const name of ["select","eq","order","limit","single"])q[name]=()=>q;
    q.then=(resolve:any)=>Promise.resolve(resolve({data:table==="system_config"?{master_enabled:true,prospecting_enabled:true,outbound_mode:"review",outbound_auto_paused:false,prospecting_from_email:"qa@example.invalid"}:[],error:null}));return q;},rpc(){rpcs++;throw Error("No claim allowed");}};
  const result=await handleOutreachRequest(new Request("https://example.invalid/qa"),{authorize:()=>Promise.resolve(null),createClient:()=>db} as never);
  assert(result.status===500&&!rpcs,"unconfigured adapter is visible and cannot claim/reserve/send");
  assert((await result.json()).error==="handoff_coordinator_not_configured","owner sees missing capability rather than false success");
});
