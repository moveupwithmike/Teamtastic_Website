import { handleOutreachRequest } from "../functions/send-approved-outreach/handler.ts";
function assert(v: unknown,m:string): asserts v {if(!v)throw Error(m);}
for(const scenario of ["auth","off","prospecting_disabled","master_off","recovery","recovery_error"]) {
  Deno.test(`outreach history and send gates: ${scenario}`,async()=>{
    const calls:string[]=[];let clients=0;
    const db={from(table:string){const q:any={};for(const m of ["select","eq","order","limit","single"])q[m]=()=>q;
      q.then=(resolve:any)=>Promise.resolve(resolve({data:table==="system_config"?{master_enabled:scenario!=="master_off",outbound_mode:scenario==="prospecting_disabled"?"review":"off",prospecting_enabled:false}:scenario.startsWith("recovery")?[{id:"accepted"}]:[],error:null}));return q;},rpc(name:string){calls.push(name);if(name!=="finalize_marketing_email_attempt")throw Error("Sending/claim forbidden during gate test");return Promise.resolve({data:{finalized:true},error:scenario==="recovery_error"?{message:"save failed"}:null});}};
    const r=await handleOutreachRequest(new Request("https://example.invalid/qa"),{authorize:()=>Promise.resolve(scenario==="auth"?new Response("Unauthorized",{status:401}):null),createClient:()=>{clients++;return db;}} as never);
    assert(r.status===(scenario==="auth"?401:scenario==="recovery_error"?500:200),"auth, off or repair response");
    assert(clients===(scenario==="auth"?0:1),"auth must precede data access");
    assert(calls.length===(scenario.startsWith("recovery")?1:0),"only history finalization may run while sending is off");
  });
}
