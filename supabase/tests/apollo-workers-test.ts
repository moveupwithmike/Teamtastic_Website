import { handleApolloDiscovery } from "../functions/discover-apollo-candidates/handler.ts";
import { handleApolloEnrichment } from "../functions/process-apollo-enrichment/handler.ts";
function assert(v:unknown,m:string):asserts v{if(!v)throw Error(m);}
const campaign={id:'campaign',approved_at:'2026-11-22',research_status:'researching',candidate_limit:30,targeting:{titles:['people operations'],seniorities:['manager'],locations:['United States'],employee_min:25,employee_max:250}};
function builder(table:string,resolve:(t:string,c:any[])=>any){const calls:any[]=[];const q:any={};for(const m of ['select','eq','in','order','limit','single','maybeSingle','insert','update','upsert'])q[m]=(...args:any[])=>{calls.push({m,args});return q;};q.then=(done:any)=>Promise.resolve(done(resolve(table,calls)));return q;}
for(const kind of ['discovery','enrichment'] as const)for(const scenario of ['auth','off','normal','limit_one','busy','claim_error','http_error','timeout','malformed','receipt_error','finalize_error','recover_off','recovery_error','followon_error']){
 Deno.test(`Apollo ${kind}: ${scenario}`,async()=>{
  let fetches=0;let finalized=0;let followons=0;let failedArgs:any=null;let savedResponse:any=null;let requestUrl='';const rpcNames:string[]=[];
  const db={from(table:string){return builder(table,(table,calls)=>{
   if(table==='apollo_provider_attempts'){
    const status=calls.find(c=>c.m==='eq'&&c.args[0]==='status')?.args[1];
    return{data:status==='accepted'&&['recover_off','recovery_error'].includes(scenario)?[{run_id:'old'}]:status==='recorded'&&finalized>followons?[{run_id:'run'}]:[],error:null};
   }
   if(table==='system_config')return{data:{master_enabled:true,phase3_apollo_discovery_enabled:!['off','recover_off'].includes(scenario),phase3_enrichment_enabled:!['off','recover_off'].includes(scenario),active_sales_campaign_id:'campaign'},error:null};
   if(table==='source_runs')return{data:{id:'run'},error:null};
   throw Error('Unexpected table '+table);
  });},rpc(name:string,args:any){rpcNames.push(name);
   if(name==='begin_apollo_provider_attempt')return Promise.resolve({data:scenario==='busy'?{allowed:false,reason:'provider_attempt_requires_recovery'}:{allowed:true,campaign,page:3,limit:1,requests:[{id:'request',apollo_candidates:{id:'candidate',apollo_person_id:'person'}}]},error:scenario==='claim_error'?{message:'claim unavailable'}:null});
   if(name==='record_apollo_provider_result'){savedResponse=args.p_response;return Promise.resolve({data:null,error:scenario==='receipt_error'?{message:'receipt failed'}:null});}
   if(name==='finalize_apollo_provider_result'){finalized++;return Promise.resolve({data:{completed:1,created:1},error:['finalize_error','recovery_error'].includes(scenario)?{message:'atomic save failed'}:null});}
   if(name==='advance_campaign_research')return Promise.resolve({data:null,error:scenario==='followon_error'?{message:'stage unavailable'}:null});
   if(name==='finish_apollo_followon'){followons++;return Promise.resolve({data:null,error:null});}
   if(name==='fail_apollo_provider_attempt'){failedArgs=args;return Promise.resolve({data:null,error:null});}
   throw Error(name);
  }};
  const old=Deno.env.get('APOLLO_API_KEY');Deno.env.set('APOLLO_API_KEY','synthetic-qa-only');let response:Response;
  try{const handler=kind==='discovery'?handleApolloDiscovery:handleApolloEnrichment;
   response=await handler(new Request('https://example.invalid/qa',{method:'POST',body:'{}'}),{authorize:async()=>scenario==='auth'?new Response('Unauthorized',{status:401}):null,createClient:()=>db,fetcher:async(url:any,opts:any)=>{
    fetches++;requestUrl=String(url);
    if(scenario==='timeout')throw Error('QA timeout');
    if(scenario==='http_error')return new Response('',{status:429});
    if(scenario==='malformed')return Response.json({unexpected:true});
    if(kind==='enrichment'){
     const body=JSON.parse(opts.body);assert(body.details.length===1&&body.details[0].id==='person','bounded claimed enrichment only');
     assert(requestUrl.includes('reveal_personal_emails=false')&&requestUrl.includes('reveal_phone_number=false'),'never reveal personal email or phone');
     return Response.json({matches:[{id:'person',email:'qa@example.invalid',email_status:'verified',phone:'MUST NOT BE SAVED',organization:{primary_domain:'example.invalid',estimated_num_employees:100}},{id:'unclaimed',email:'ignore@example.invalid'}]});
    }
    return Response.json({people:[{id:'person',organization:{name:'QA'}},{id:'extra',organization:{name:'Extra'}}]});
   }} as never);
  }finally{old===undefined?Deno.env.delete('APOLLO_API_KEY'):Deno.env.set('APOLLO_API_KEY',old);}
  const fail=['claim_error','http_error','timeout','malformed','receipt_error','finalize_error','recovery_error','followon_error'].includes(scenario);
  assert(response!.status===(scenario==='auth'?401:fail?500:200),'honest success/failure response');
  if(['auth','off','busy','claim_error','recover_off','recovery_error'].includes(scenario))assert(fetches===0,'no provider call before gates/claim/recovery');
  if(scenario==='recover_off')assert(finalized===1&&!rpcNames.includes('advance_campaign_research')&&!rpcNames.includes('begin_apollo_provider_attempt'),'off recovery only finalizes saved data');
  if(scenario==='receipt_error')assert(!rpcNames.includes('finalize_apollo_provider_result'),'cannot finalize without saved receipt');
  if(scenario==='finalize_error')assert(failedArgs&&response!.status===500,'failed finalization never reports completed');
  if(kind==='enrichment'&&['http_error','timeout','malformed','receipt_error','finalize_error'].includes(scenario))assert(failedArgs?.p_uncertain===true,'uncertain paid request held, not retried');
  if(kind==='discovery'&&fetches)assert(new URL(requestUrl).searchParams.get('per_page')==='1'&&new URL(requestUrl).searchParams.get('page')==='3','exact claimed limit/page');
  if(savedResponse){assert(savedResponse.length===1,'ignore oversized/unclaimed provider records');if(kind==='enrichment')assert(!('phone' in savedResponse[0]),'receipt excludes phone');}
 });
}
for(const scenario of ['bounded','run_receipt_error','search_receipt_error']) {
 Deno.test(`manual approved search: ${scenario}`,async()=>{
  let stored=0;let requested=0;
  const approved={id:'search',status:'queued',run_receipt_id:'receipt',max_contacts:1,estimated_credits:0,hard_credit_cap:0,titles:['people'],seniorities:['manager'],locations:['United States'],employee_min:25,employee_max:250};
  const db={from(table:string){return builder(table,(table,calls)=>{
   const write=calls.find(c=>['update','insert','upsert'].includes(c.m));
   if(table==='apollo_provider_attempts')throw Error('Manual search must remain independent of automatic recovery');
   if(table==='system_config')return{data:{master_enabled:true,eddie_apollo_search_enabled:true,eddie_apollo_search_max_contacts:25,phase3_apollo_discovery_enabled:false},error:null};
   if(table==='protected_lead_searches')return{data:{...approved,status:write?.args[0].status||'queued'},error:scenario==='search_receipt_error'&&write?.args[0].status==='completed'?{message:'receipt failed'}:null};
   if(table==='source_runs')return{data:{id:'run'},error:scenario==='run_receipt_error'&&write?.args[0].status==='completed'?{message:'run receipt failed'}:null};
   if(table==='apollo_candidates'){stored++;return{data:{id:'candidate'},error:null};}
   return{data:null,error:null};
  });},rpc(){throw Error('Manual search must not reserve automatic or paid work');}};
  const old=Deno.env.get('APOLLO_API_KEY');Deno.env.set('APOLLO_API_KEY','qa-only');let response:Response;
  try{response=await handleApolloDiscovery(new Request('https://example.invalid/qa',{method:'POST',body:JSON.stringify({search_request_id:'search',receipt_id:'receipt'})}),{authorize:async()=>null,createClient:()=>db,fetcher:async(url:any)=>{requested=Number(new URL(url).searchParams.get('per_page'));return Response.json({people:[{id:'one'},{id:'extra'}]});}} as never);}finally{old===undefined?Deno.env.delete('APOLLO_API_KEY'):Deno.env.set('APOLLO_API_KEY',old);}
  assert(requested===1&&stored===1,'manual maximum is enforced at request and storage');
  assert(response!.status===(scenario==='bounded'?200:500),'manual receipt failures are not success');
 });
}
