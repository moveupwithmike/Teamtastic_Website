import {handleMarketingSync} from '../functions/sync-marketing-performance/handler.ts';
import {syncGoogleAds} from '../functions/_shared/marketing-performance.ts';
type Dependencies = NonNullable<Parameters<typeof handleMarketingSync>[1]>;
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
function harness(enabled=true) {
 const writes: Record<string,unknown>[]=[];
 let clients=0;
 const db={from:(table:string)=>{
  assert(table==='system_config'||table==='marketing_performance_snapshots','no cost ledger, task or protected-record access');
  const q={select:()=>q,eq:()=>q,upsert:(row:Record<string,unknown>)=>{assert(table==='marketing_performance_snapshots','only snapshot writes');writes.push(row);return q;},single:()=>Promise.resolve(table==='system_config'?{data:{master_enabled:true,marketing_reporting_sync_enabled:enabled}}:{data:{id:'fictional-receipt'}})};
  return q;
 }};
 const deps:Dependencies={authorize:()=>Promise.resolve(null),createClient:()=>{clients++;return db as unknown as ReturnType<Dependencies['createClient']>;},syncers:[],now:()=>new Date('2030-01-02T12:00:00Z')};
 return {deps,writes,clients:()=>clients};
}
const request=(body?:string)=>new Request('https://fictional.invalid/report',{method:'POST',body});
Deno.test('Google-only read calls and saves Google once, never calls other adapters or cost ledgers',async()=>{
 const h=harness();let google=0;
 h.deps.syncers=[{platform:'google_ads',sync:()=>{google++;return Promise.resolve({customer_id:'1234567890',campaigns:[]});}},{platform:'google_analytics',sync:()=>Promise.reject(Error('unrequested analytics'))},{platform:'meta_ads',sync:()=>Promise.reject(Error('unrequested Meta'))}];
 const result=await handleMarketingSync(request('{"providers":["google_ads"]}'),h.deps);const body=await result.json();
 assert(result.status===200&&body.synced,'successful report receipt');assert(google===1&&h.writes.length===1,'exactly one read and receipt');assert(h.writes[0].platform==='google_ads'&&h.writes[0].error===null,'only Google saved');assert(Object.keys(body.results).join()==='google_ads','other providers not reported as checked');
});
Deno.test('existing empty-body and {} schedule keeps all existing adapters and dedicated Search Console skip',async()=>{
 for(const body of [undefined,'{}']){
  const h=harness();const calls:string[]=[];
  h.deps.syncers=['google_analytics','google_ads','meta_ads','google_search_console'].map(platform=>({platform,sync:()=>{assert(platform!=='google_search_console','dedicated collector unchanged');calls.push(platform);return Promise.resolve({});}}));
  const result=await handleMarketingSync(request(body),h.deps);
  assert(result.status===200&&calls.join()==='google_analytics,google_ads,meta_ads','scheduled providers unchanged');assert(h.writes.length===3,'same scheduled receipts');
 }
});
Deno.test('malformed, misspelled, expanded and oversized selections cannot fall back to all providers',async()=>{
 for(const body of ['null','[]','true','{','{"provider":"google_ads"}','{"providers":null}','{"providers":[]}','{"providers":"google_ads"}','{"providers":["meta_ads"]}','{"providers":["google_ads","meta_ads"]}','{"providers":["google_ads","google_ads"]}','{"providers":["google_ads"],"activate":true}',' '.repeat(1025)]){
  const h=harness();h.deps.syncers=[{platform:'google_ads',sync:()=>Promise.reject(Error('must not call'))}];
  const r=await handleMarketingSync(request(body),h.deps);assert(r.status===400,'invalid body must fail closed');assert(h.clients()===0&&h.writes.length===0,'no database or provider activity');
 }
});
Deno.test('auth denial happens before body consumption or client construction',async()=>{
 const h=harness();h.deps.authorize=()=>Promise.resolve(new Response('Unauthorized',{status:401}));
 const r=await handleMarketingSync(request('{'),h.deps);assert(r.status===401&&h.clients()===0,'auth preserved');
});
Deno.test('Google-only request respects existing disabled reporting gate',async()=>{
 const h=harness(false);h.deps.syncers=[{platform:'google_ads',sync:()=>Promise.reject(Error('off gate must prevent call'))}];
 const r=await handleMarketingSync(request('{"providers":["google_ads"]}'),h.deps);assert((await r.json()).skipped&&h.writes.length===0,'no report/save while disabled');
});
Deno.test('missing or duplicate Google adapters fail closed without database construction',async()=>{
 for(const count of [0,2]){
  const h=harness();h.deps.syncers=Array.from({length:count},()=>({platform:'google_ads',sync:()=>Promise.reject(Error('must not run'))}));
  const r=await handleMarketingSync(request('{"providers":["google_ads"]}'),h.deps);assert(r.status===503&&h.clients()===0,'adapter must be uniquely selected');
 }
});
Deno.test('Google-only provider denial remains failure with one error receipt and no invented metrics',async()=>{
 const h=harness();let calls=0;h.deps.syncers=[{platform:'google_ads',sync:()=>{calls++;return Promise.reject(Error('google_ads_search_403__customer_not_enabled'));}}];
 const r=await handleMarketingSync(request('{"providers":["google_ads"]}'),h.deps);const body=await r.json();
 assert(r.status===503&&!body.synced&&calls===1&&h.writes.length===1,'no retry or false success');assert(h.writes[0].error==='google_ads_search_403__customer_not_enabled'&&JSON.stringify(h.writes[0].metrics)==='{}','error retained, no costs invented');
});
Deno.test('fictional Google search to saved receipt preserves positive costs, currency and bounded coverage',async()=>{
 const keys=['GOOGLE_MARKETING_CLIENT_ID','GOOGLE_MARKETING_CLIENT_SECRET','GOOGLE_MARKETING_REFRESH_TOKEN','GOOGLE_ADS_CUSTOMER_ID','GOOGLE_ADS_LOGIN_CUSTOMER_ID'];
 const saved=keys.map(key=>Deno.env.get(key));const originalFetch=globalThis.fetch;
 try{
  keys.forEach(key=>Deno.env.delete(key));
  Deno.env.set(keys[0],'fictional-client');Deno.env.set(keys[1],'fictional-secret');Deno.env.set(keys[2],'fictional-refresh');Deno.env.set(keys[3],'1234567890');
  const h=harness();let calls=0;
  globalThis.fetch=(input,init)=>{
   calls++;const url=String(input);
   assert(init?.method==='POST','token exchange and report query only');
   if(calls===1){assert(url==='https://oauth2.googleapis.com/token','expected token endpoint');return Promise.resolve(Response.json({access_token:'fictional-token'}));}
   assert(calls===2&&url.endsWith('/customers/1234567890/googleAds:search'),'one selected-account search');
   const query=JSON.parse(String(init.body)).query;assert(query.includes('LAST_7_DAYS')&&query.includes('LIMIT 20'),'bounded read window');
   assert(!/mutate|create|update|delete/i.test(query),'no ad writes');
   return Promise.resolve(Response.json({results:[{customer:{id:'1234567890',currencyCode:'USD'},campaign:{id:'42',name:'FICTIONAL QA campaign'},metrics:{costMicros:'12500000',clicks:'4',conversions:1,impressions:'100'}}]}));
  };
  h.deps.syncers=[{platform:'google_ads',sync:syncGoogleAds},{platform:'meta_ads',sync:()=>Promise.reject(Error('unrequested provider'))}];
  const result=await handleMarketingSync(request('{"providers":["google_ads"]}'),h.deps);
  assert(result.status===200&&calls===2&&h.writes.length===1,'isolated integration success');
  const metrics=h.writes[0].metrics as {customer_id:string,campaigns:{cost_amount:number,cost_usd:number,currency:string}[],coverage:{complete:boolean,scope:string}};
  assert(metrics.customer_id==='1234567890'&&metrics.campaigns[0].cost_amount===12.5&&metrics.campaigns[0].cost_usd===12.5&&metrics.campaigns[0].currency==='USD','micros converted exactly with currency');
  assert(metrics.coverage.complete&&metrics.coverage.scope.includes('not campaign inventory'),'bounded scope retained');
  assert(!('roas' in metrics),'provider conversions do not invent business ROI');
 }finally{globalThis.fetch=originalFetch;keys.forEach((key,i)=>saved[i]===undefined?Deno.env.delete(key):Deno.env.set(key,saved[i]!));}
});
