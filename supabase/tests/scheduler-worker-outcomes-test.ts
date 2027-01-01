import {assert, assertEquals} from "jsr:@std/assert@1";
import {handleConversionAudit} from "../functions/audit-conversion-pages/handler.ts";
import {handleGmailRequest} from "../functions/ingest-gmail-replies/handler.ts";

type Row = Record<string, unknown>;
type Mode = "ok" | "error" | "zero" | "wrong" | "status" | "time" | "cursor" | "counter";

async function audit(mode: Mode, options: {offline?:boolean;deny?:boolean} = {}) {
  const id="43214321-4321-4321-8321-432143214321";
  let visited=0, reads=0;
  const createClient=()=>({from(table:string){
    if(table==="tasks") return {upsert:()=>({error:null})};
    assertEquals(table,"conversion_health_runs");
    const filters:Row={};
    let write:Row|null=null;
    const q={
      insert:()=>q,
      select:()=>q,
      eq:(k:string,v:unknown)=>{filters[k]=v;return q;},
      update:(r:Row)=>{write=r;return q;},
      single:()=>{
        if(!write)return {data:{id},error:null};
        reads++;
        assertEquals(filters,{id,status:"running"});
        const data:Row={id,...write};
        if(mode==="wrong")data.id="different";
        if(mode==="status")data.status="running";
        if(mode==="time")data.completed_at=null;
        if(mode==="counter")data.checks_failed=42;
        return {data:mode==="zero"?null:data,error:mode==="error"?{message:"private details"}:null};
      }
    };
    return q;
  }});
  const response=await handleConversionAudit(new Request("https://example.invalid",{method:"POST"}),{
    createClient, authorize:()=>options.deny?new Response(null,{status:401}):null,
    fetcher:async()=>{
      visited++;
      if(options.offline)throw new Error("fictional outage");
      return new Response("Preferred event date Event time zone December prime-time dates are limited 60-minute");
    }
  } as never);
  const raw=await response.text();
  assert(!raw.includes("private details"));
  return {status:response.status,body:raw?JSON.parse(raw):null,visited,reads,id};
}
Deno.test("audit requires authentication before accessing any page",async()=>{
  const r=await audit("ok",{deny:true});
  assertEquals([r.status,r.visited,r.reads],[401,0,0]);
});
Deno.test("healthy conversion outcome requires the stored audit identity and counts",async()=>{
  const r=await audit("ok");
  assertEquals([r.status,r.visited,r.reads],[200,3,1]);
  assertEquals(r.body,{persisted:true,run_id:r.id,status:"healthy",checks_passed:15,checks_failed:0,
    pages:["/virtual-holiday-party","/virtual-year-end-team-celebration","/virtual-holiday-party-for-large-groups"]});
});
Deno.test("recorded page failures stay visible as failed",async()=>{
  const r=await audit("ok",{offline:true});
  assertEquals([r.body.status,r.body.checks_failed],["failed",15]);
});
for(const mode of ["error","zero","wrong","status","time","counter"] as const){
  Deno.test("conversion rejects unconfirmed persistence: "+mode,async()=>{
    const r=await audit(mode);
    assertEquals([r.status,r.body],[500,{error:"conversion_health_failed"}]);
  });
}

async function inbox(mode:Mode, count:number, paged=false, resume=false) {
  const mailbox="fixture@example.invalid";
  const old="2026-01-01T12:00:00.000Z";
  const cursor="synthetic-page-two";
  const state:Row={mailbox,provider:"gmail",status:resume?"syncing":"healthy",last_synced_at:old,
    metadata:resume?{next_page_token:cursor,scan_query:"fixture-search"}:{}};
  let reads=0,lookups=0;
  const client={from(table:string){
    let mutation:Row|null=null;
    const filters:Row={};
    const q={
      select:()=>q,eq:(k:string,v:unknown)=>{filters[k]=v;return q;},
      insert:()=>({error:null}),
      upsert:(v:Row)=>{Object.assign(state,v);return {data:null,error:null};},
      update:(v:Row)=>{mutation=v;return q;},
      maybeSingle:()=>{
        if(table==="messages"){lookups++;return {data:{id:"existing"},error:null};}
        assertEquals(table,"mailbox_sync_state");
        return {data:{...state},error:null};
      },
      single:()=>{
        if(table==="system_config")return {data:{master_enabled:true,gmail_ingestion_enabled:true,gmail_llm_classification_enabled:false},error:null};
        assertEquals(table,"mailbox_sync_state");
        assertEquals(filters,{mailbox,status:"syncing"});
        reads++;
        const data:Row={...state,...mutation};
        if(mode==="ok")Object.assign(state,data);
        if(mode==="wrong")data.mailbox="other@example.invalid";
        if(mode==="status")data.status="unknown";
        if(mode==="time")data.last_synced_at=old;
        if(mode==="cursor")data.metadata={...data.metadata as Row,next_page_token:"unexpected"};
        return {data:mode==="zero"?null:data,error:mode==="error"?{message:"private details"}:null};
      }
    };
    return q;
  }};
  const fetcher=async(input:string|URL|Request)=>{
    const url=new URL(String(input));
    if(url.hostname.includes("oauth2"))return Response.json({access_token:"fixture"});
    if(url.pathname.endsWith("/profile"))return Response.json({emailAddress:mailbox});
    assert(url.pathname.endsWith("/messages"));
    assertEquals(url.searchParams.get("maxResults"),"50");
    if(resume){
      assertEquals(url.searchParams.get("pageToken"),cursor);
      assertEquals(url.searchParams.get("q"),"fixture-search");
    }
    return Response.json({messages:Array.from({length:count},(_,i)=>({id:"record-"+i})),...(paged?{nextPageToken:cursor}:{})});
  };
  const keys=["GMAIL_CLIENT_ID","GMAIL_CLIENT_SECRET","GMAIL_REFRESH_TOKEN","GMAIL_MAILBOX"];
  const before=keys.map(key=>Deno.env.get(key));
  try {
    for(const key of keys)Deno.env.set(key,key==="GMAIL_MAILBOX"?mailbox:"synthetic");
    const response=await handleGmailRequest(new Request("https://example.invalid",{method:"POST"}),{
      createClient:()=>client,fetcher,authorize:async()=>null,serviceAuthorized:async()=>false,
    } as never);
    const raw=await response.text();
    for(const secret of [mailbox,cursor,"fixture-search","private details"])assert(!raw.includes(secret));
    return {status:response.status,body:response.ok?JSON.parse(raw):null,state,old,cursor,reads,lookups};
  } finally {
    keys.forEach((key,i)=>{const value=before[i];if(value===undefined)Deno.env.delete(key);else Deno.env.set(key,value);});
  }
}
for(const size of [0,1,50]){
  Deno.test("Gmail terminal page of "+size+" checkpoints all returned rows",async()=>{
    const r=await inbox("ok",size);
    assertEquals([r.status,r.body.sync_completed,r.reads,r.lookups,r.state.status],[200,true,1,size,"healthy"]);
    assertEquals((r.state.metadata as Row).next_page_token,null);
    assert(r.state.last_synced_at!==r.old);
  });
  Deno.test("Gmail continuation page of "+size+" keeps previous checkpoint",async()=>{
    const r=await inbox("ok",size,true);
    assertEquals([r.status,r.body.sync_completed,r.reads,r.state.status,r.state.last_synced_at],[200,false,1,"syncing",r.old]);
    assertEquals((r.state.metadata as Row).next_page_token,r.cursor);
  });
}
for(const mode of ["error","zero","wrong","status","time","cursor"] as const){
  Deno.test("Gmail rejects unverified final cursor: "+mode,async()=>{
    const r=await inbox(mode,3,false,true);
    assertEquals([r.status,r.reads,r.state.last_synced_at],[500,1,r.old]);
    assertEquals((r.state.metadata as Row).next_page_token,r.cursor);
  });
}
Deno.test("Gmail never reports completion after a provider page exceeds the requested cap",async()=>{
  const r=await inbox("ok",51,false,true);
  assertEquals([r.status,r.reads,r.lookups,r.state.last_synced_at],[500,0,0,r.old]);
  assertEquals((r.state.metadata as Row).next_page_token,r.cursor);
});
