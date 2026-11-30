import { handleOrganicCollection } from "../functions/collect-organic-opportunities/handler.ts";
import { handleSignalCollection } from "../functions/collect-phase3-signals/handler.ts";
function assert(v:unknown,m:string):asserts v{if(!v)throw Error(m);}
function query(table:string,resolve:(table:string,calls:any[])=>any){const calls:any[]=[];const q:any={};for(const m of ['select','eq','in','gte','lte','or','order','limit','single','maybeSingle','insert','upsert','update'])q[m]=(...args:any[])=>{calls.push({m,args});return q;};q.then=(done:any)=>Promise.resolve(done(resolve(table,calls)));return q;}
for(const scenario of ['auth','off','approval_off','source_off','source_missing','fresh','draft_error','unconfirmed_draft','recover_duplicate','recovery_error','zero_cap','count_error','oauth_429','search_429','run_receipt_error']){
 Deno.test(`organic collector: ${scenario}`,async()=>{
  const writes:any[]=[];const tables:string[]=[];const rpcs:string[]=[];let fetches=0;
  const db={from(table:string){tables.push(table);return query(table,(table,calls)=>{
   const write=calls.find(c=>['insert','update','upsert'].includes(c.m));if(write)writes.push({table,value:write.args[0]});
   let data:any=null,error:any=null,count:any=0;
   if(table==='system_config')data={master_enabled:true,organic_research_enabled:scenario!=='off',organic_reddit_commercial_approval_confirmed:scenario!=='approval_off',organic_drafting_enabled:true,organic_scoring_enabled:true,organic_daily_opportunity_cap:scenario==='zero_cap'?0:10,organic_min_draft_score:80};
   if(table==='organic_sources'){data={id:'source',enabled:scenario!=='source_off',daily_cap:10,config:{queries:['team event']}};if(scenario==='source_missing')error={message:'missing'};}
   if(table==='organic_source_runs'){data={id:'run'};if(scenario==='run_receipt_error'&&write?.args[0].status==='completed')error={message:'receipt save failed'};}
   if(table==='organic_opportunities'){data=write?(scenario==='recover_duplicate'?null:{id:'opp',tracking_token:'token',intent_score:95}):null;if(scenario==='count_error'&&!write)error={message:'count read failed'};}
   return{data,error,count};
  });},rpc(name:string){rpcs.push(name);return Promise.resolve({data:name==='organic_drafts_needing_recovery'?(['recover_duplicate','recovery_error'].includes(scenario)?[{id:'opp',tracking_token:'token',recommended_page:'/virtual-holiday-party'}]:[]):scenario==='unconfirmed_draft'?null:{saved:true,existing:false},error:(scenario==='recovery_error'||scenario==='draft_error')&&name==='save_organic_review_draft'?{message:'draft save failed'}:null});}};
  const names=['REDDIT_CLIENT_ID','REDDIT_CLIENT_SECRET'];const old=names.map(n=>Deno.env.get(n));names.forEach(n=>Deno.env.set(n,'synthetic-qa-only'));
  let response:Response;
  try{response=await handleOrganicCollection(new Request('https://example.invalid/qa',{method:'POST'}),{authorize:async()=>scenario==='auth'?new Response('Unauthorized',{status:401}):null,createClient:()=>db,fetcher:async(url:any)=>{
   fetches++;if(String(url).includes('access_token'))return Response.json({access_token:'fake-token'},{status:scenario==='oauth_429'?429:200});
   return Response.json({data:{children:[{data:{id:'post',title:'Planning virtual corporate holiday team building event for 100 employees next week, need vendor budget ideas',selftext:'Remote company team event',permalink:'/r/qa/post',created_utc:Date.now()/1000}}]}},{status:scenario==='search_429'?429:200});
  }} as never);}finally{names.forEach((n,i)=>old[i]===undefined?Deno.env.delete(n):Deno.env.set(n,old[i]!));}
  const failed=['source_missing','draft_error','unconfirmed_draft','recovery_error','count_error','oauth_429','search_429','run_receipt_error'].includes(scenario);
  assert(response!.status===(scenario==='auth'?401:failed?500:200),'collector must report failed work');
  assert(!writes.some(w=>w.table==='organic_opportunities'&&w.value.status==='drafted'),'no non-atomic drafted updates');
  if(['auth','off','approval_off','source_off','source_missing','zero_cap','count_error','recovery_error'].includes(scenario))assert(fetches===0,'gates and failed recovery must precede provider calls');
  if(['auth','off','approval_off'].includes(scenario))assert(!tables.includes('organic_sources'),'off gate must precede source lookup');
  if(['fresh','draft_error','unconfirmed_draft','recover_duplicate'].includes(scenario))assert(rpcs.includes('save_organic_review_draft'),'draft uses atomic save');
  if(scenario==='recover_duplicate'){const result=await response!.json();assert(result.created===0&&result.recovered===1,'recover missing draft even when discovery sees duplicate');}
 });
}
for(const scenario of ['auth','off','source_off','source_missing','article','429','provider_error','network_error','pause_save_error','held_cooldown','invalid_payload','run_receipt_error','company_receipt_error','company_receipt_missing','substring_company','nonword_company']){
 Deno.test(`news collector: ${scenario}`,async()=>{
  let fetches=0;const tables:string[]=[];const writes:any[]=[];
  const db={rpc:async(name:string)=>({data:name==='reserve_website_news_request'?(scenario==='held_cooldown'?{allowed:false,reason:'provider_cooldown',retry_at:new Date(Date.now()+900000).toISOString()}:{allowed:true}):{saved:true,retry_at:new Date(Date.now()+900000).toISOString()},error:scenario==='pause_save_error'&&name==='defer_website_news_requests'?{message:'unavailable'}:null}),from(table:string){tables.push(table);return query(table,(table,calls)=>{const write=calls.find(c=>['update','insert','upsert'].includes(c.m));if(write)writes.push({table,value:write.args[0]});let data:any={id:'saved'},error:any=null;
   if(table==='system_config')data={master_enabled:true,phase3_research_enabled:scenario!=='off',phase3_signal_company_limit:['provider_error','network_error','pause_save_error'].includes(scenario)?2:1};
   if(table==='signal_sources'){data={id:'source',enabled:scenario!=='source_off',config:{}};if(scenario==='source_missing')error={message:'missing'};}
   if(table==='companies'&&!write)data=[{id:'company',name:scenario==='substring_company'?'Acme':scenario==='nonword_company'?'株式会社':'QA Company',metadata:{}},...(['provider_error','network_error','pause_save_error'].includes(scenario)?[{id:'company-two',name:'Second QA Company',metadata:{}}]:[])];
   if(table==='companies'&&write&&scenario==='company_receipt_error')error={message:'checkpoint write failed'};
   if(table==='companies'&&write&&scenario==='company_receipt_missing')data=null;
   if(table==='source_runs'&&write?.m==='update'&&scenario==='run_receipt_error')error={message:'receipt failed'};
   return{data,error};});}};
  const response=await handleSignalCollection(new Request('https://example.invalid/qa',{method:'POST'}),{authorize:async()=>scenario==='auth'?new Response('Unauthorized',{status:401}):null,createClient:()=>db,fetcher:async()=>{fetches++;if(scenario==='network_error')throw new TypeError('network unavailable');return ['429','pause_save_error'].includes(scenario)?new Response('',{status:429,headers:{'retry-after':'0'}}):scenario==='provider_error'?new Response('',{status:503}):Response.json(scenario==='invalid_payload'?{}:{articles:[{title:scenario==='substring_company'?'Acmeology opens new office':scenario==='nonword_company'?'Unrelated Company opens new office':'QA Company opens new office',url:'https://example.invalid/article',language:'English'}]});}} as never);
  assert(response.status===(scenario==='auth'?401:['source_missing','run_receipt_error'].includes(scenario)?500:['429','provider_error','network_error','pause_save_error','held_cooldown','invalid_payload','company_receipt_error','company_receipt_missing'].includes(scenario)?503:200),'expected gate or collection response');
  if(['auth','off','source_off','source_missing'].includes(scenario))assert(fetches===0,'no provider work while off/missing setup');
  if(scenario==='off')assert(!tables.includes('signal_sources'),'news off gate must precede source lookup');
  if(['substring_company','nonword_company'].includes(scenario))assert(!writes.some(w=>w.table==='signals'),'partial/empty normalized company identity must not create a signal');
  if(['company_receipt_error','company_receipt_missing'].includes(scenario)){const result=await response.clone().json();assert(result.companies_completed===0&&result.failed_companies===1,'unconfirmed company checkpoint is a failed lookup');}
  if(scenario==='held_cooldown'){const result=await response.clone().json();assert(fetches===0&&result.stop_reason==='provider_cooldown'&&!result.rate_limited&&result.retry_at,'held request is not mislabelled a new provider429');}
  if(scenario==='pause_save_error'){const result=await response.clone().json();assert(fetches===1&&result.stop_reason==='news_cooldown_save_failed'&&!result.retry_at,'failed pause persistence must stop batch');}
  if(scenario==='article')assert(writes.some(w=>w.table==='signals'),'mock article creates signal');
  if(scenario==='429'){const result=await response.json();assert(fetches===1&&result.rate_limited&&result.retry_at&&result.failed_companies===1,'one request, persistent cooldown and honest throttle report');}
  if(['provider_error','network_error'].includes(scenario)){const result=await response.json();assert(fetches===1&&result.failed_companies===1&&result.companies_attempted===1&&result.stop_reason==='provider_unavailable'&&!result.rate_limited&&result.retry_at,'outage stops batch with honest persistent pause');}
  if(['429','provider_error','network_error','pause_save_error','held_cooldown','invalid_payload'].includes(scenario))assert(!writes.some(w=>w.table==='companies'),'failed research must remain due');
 });
}
