import {handleMarketingSync} from '../functions/sync-marketing-performance/handler.ts';
function assert(v:unknown,m:string){if(!v)throw Error(m);}
Deno.test('report sync checks save receipts and isolates provider failures',async()=>{
 for(const mode of ['ok','error','empty','throw','provider']){
  let saved=0;
  const db={from:(table:string)=>{
   const q:any={select:()=>q,eq:()=>q,upsert:()=>{saved++;return q;},single:async()=>table==='system_config'?{data:{master_enabled:true,marketing_reporting_sync_enabled:true}}:mode==='throw'?Promise.reject(Error('network')):mode==='error'?{data:null,error:{}}:mode==='empty'?{data:null}:{data:{id:'qa'}}}; return q;
  }};
  const r=await handleMarketingSync(new Request('https://example.invalid',{method:'POST'}),{authorize:async()=>null,createClient:()=>db as any,syncers:[{platform:'google_ads',sync:async()=>{if(mode==='provider')throw Error('secret provider payload');return {campaigns:[]};}},{platform:'meta_ads',sync:async()=>null}],now:()=>new Date()});
  const b=await r.json();assert(saved===1,'one receipt');assert(r.status===(mode==='ok'?200:503),'accurate HTTP');assert(b.synced===(mode==='ok'),'accurate result');assert(b.results.meta_ads==='not_connected','provider isolation');assert(!JSON.stringify(b).includes('secret'),'safe error');
 }
});
Deno.test('unauthorized sync never constructs a database client or calls a provider',async()=>{
 const r=await handleMarketingSync(new Request('https://example.invalid',{method:'POST'}),{authorize:async()=>new Response('Unauthorized',{status:401}),createClient:()=>{throw Error('must not run');},syncers:[{platform:'google_ads',sync:()=>{throw Error('must not run');}}],now:()=>new Date()});assert(r.status===401,'unauthorized');
});
Deno.test('disabled sync never fetches reports and does not overwrite Search Console',async()=>{
 let called=false;
 const r=await handleMarketingSync(new Request('https://example.invalid',{method:'POST'}),{authorize:async()=>null,createClient:()=>({from:()=>({select:()=>({eq:()=>({single:async()=>({data:{master_enabled:true,marketing_reporting_sync_enabled:false}})})})})}) as any,syncers:[{platform:'google_ads',sync:async()=>{called=true;return {};}}],now:()=>new Date()});
 assert((await r.json()).skipped && !called,'off gate');
});
Deno.test('dedicated Search Console snapshot cannot be overwritten by generic sync',async()=>{
 let called=false;
 const r=await handleMarketingSync(new Request('https://example.invalid',{method:'POST'}),{authorize:async()=>null,createClient:()=>({from:()=>({select:()=>({eq:()=>({single:async()=>({data:{master_enabled:true,marketing_reporting_sync_enabled:true}})})})})}) as any,syncers:[{platform:'google_search_console',sync:async()=>{called=true;return {};}}],now:()=>new Date()});
 assert((await r.json()).results.google_search_console==='dedicated_collector' && !called,'separate collector');
});

Deno.test('safe Ads denial reason survives the failure receipt without becoming a successful report',async()=>{
 let saved:any;
 const db={from:(table:string)=>{const q:any={select:()=>q,eq:()=>q,upsert:(v:any)=>{saved=v;return q;},single:async()=>table==='system_config'?{data:{master_enabled:true,marketing_reporting_sync_enabled:true}}:{data:{id:'fictional'}}};return q;}};
 const response=await handleMarketingSync(new Request('https://example.invalid',{method:'POST'}),{authorize:async()=>null,createClient:()=>db as any,syncers:[{platform:'google_ads',sync:async()=>{throw Error('google_ads_search_403__service_disabled');}}],now:()=>new Date('2026-12-17T18:00:00Z')});
 const body=await response.json();assert(response.status===503&&!body.synced,'failure remains failure');assert(saved.error==='google_ads_search_403__service_disabled','reason retained');assert(JSON.stringify(saved.metrics)==='{}','no invented cost or successful account report');
});
