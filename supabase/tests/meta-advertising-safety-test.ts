import {handleAdvertisingSafety} from '../functions/enforce-advertising-safety/handler.ts';
function assert(v:unknown,m:string):asserts v{if(!v)throw Error(m);}
for(const mode of ['within','cap','currency','timezone','owner','multiple','budget','expired','missing_spend','readback','receipt'])Deno.test('Meta safety worker: '+mode,async()=>{
 const now=Date.parse('2026-11-27T20:00:00Z'),calls:any[]=[],writes:any[]=[];
 let status='ACTIVE';
 const control={id:'qa-only',platform:'meta_ads',external_campaign_id:'222',external_budget_id:'333',daily_budget_cents:500,hard_daily_cap_cents:1000,currency:'USD',time_zone:'America/New_York',auto_pause_at:mode==='expired'?'2026-11-27T19:00:00Z':'2026-11-28T05:00:00Z',status:'active'};
 const config={master_enabled:true,advertising_master_enabled:true,advertising_safety_monitor_enabled:true,google_ads_write_enabled:false,meta_ads_write_enabled:true};
 const db={from(table:string){let update:any;const q:any={select(){return q;},eq(){return q;},single(){return q;},update(value:any){update=value;writes.push(value);return q;},then(resolve:any){return Promise.resolve(resolve(table==='system_config'?{data:config}:update?{data:mode==='receipt'&&update.status==='paused'?null:{id:control.id},error:null}:{data:[control]}));}};return q;}};
 const env:Record<string,string>={META_AD_ACCOUNT_ID:'111',META_GRAPH_API_VERSION:'v25.0',META_MARKETING_ACCESS_TOKEN:'qa-token'};
 const r=await handleAdvertisingSafety(new Request('https://example.invalid',{method:'POST'}),{authorizeServiceRole:async()=>true,authorizeWebhook:async()=>null,createClient:()=>db as any,env:k=>env[k],now:()=>now,fetcher:async(url:any,o:any)=>{
  calls.push([String(url),o]);assert(!String(url).includes('qa-token'),'no credential in URL');
  if(o.method==='POST'){status=mode==='readback'?'ACTIVE':'PAUSED';return Response.json({success:true});}
  const path=new URL(url).pathname;
  if(path.endsWith('/act_111'))return Response.json({id:'act_111',account_id:'111',account_status:1,currency:mode==='currency'?'EUR':'USD',timezone_name:mode==='timezone'?'UTC':'America/New_York'});
  if(path.endsWith('/222'))return Response.json({id:'222',account_id:mode==='owner'?'999':'111',status});
  if(path.endsWith('/adsets')){const row={id:'333',campaign_id:'222',account_id:'111',status:'ACTIVE',daily_budget:mode==='budget'?'600':'500',end_time:control.auto_pause_at};return Response.json({data:mode==='multiple'?[row,row]:[row]});}
  return Response.json({data:[mode==='missing_spend'?{}:{spend:mode==='within'?'1.25':'12.00'}]});
 }});
 const result=await r.text();assert(!result.includes('qa-token'),'no credential leak');
 if(mode==='within'){assert(result.includes('within_limits'),'valid monitored context');assert(writes.some(v=>v.today_spend_cents===125),'exact cents');assert(!calls.some(([,o])=>o.method==='POST'),'no write under cap');}
 else if(['owner','readback'].includes(mode)){assert(r.status===503&&!writes.some(v=>v.status==='paused'),'unconfirmed/foreign pause cannot be reported successful');if(mode==='owner')assert(!calls.some(([,o])=>o.method==='POST'),'foreign campaign untouched');}
 else if(mode==='receipt')assert(r.status===503&&result.includes('pause_confirmed_receipt_failed'),'missing save receipt');
 else assert(writes.some(v=>v.status==='paused')&&r.status===200,'unsafe owned campaign paused and confirmed');
 if(['currency','timezone','multiple','budget','expired','missing_spend'].includes(mode))assert(!writes.some(v=>v.today_spend_cents!=null),'unknown spend never zero');
});
