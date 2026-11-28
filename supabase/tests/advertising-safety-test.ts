import{handleAdvertisingSafety}from'../functions/enforce-advertising-safety/handler.ts';
function assert(v:unknown,m:string):asserts v{if(!v)throw Error(m);}
for(const mode of ['auth','off','config_error','global_off','within','cap','tracking_error','missing_metric','invalid_json','pause_denied','unconfirmed_pause','spend_save_error','spend_save_throw','pause_receipt_error','invalid_id','invalid_schedule','meta_tracking_error','meta_unconfirmed'])Deno.test('ad safety: '+mode,async()=>{
 const calls:any[]=[],writes:any[]=[];const cfg={master_enabled:mode!=='global_off',advertising_safety_monitor_enabled:mode!=='off',advertising_master_enabled:true,google_ads_write_enabled:true,meta_ads_write_enabled:true};
 const control={external_budget_id:'333',daily_budget_cents:500,currency:'USD',time_zone:'America/New_York',id:'qa',platform:mode.startsWith('meta_')?'meta_ads':'google_ads',external_campaign_id:mode==='invalid_id'?'bad222':'222',status:'active',hard_daily_cap_cents:1000,auto_pause_at:mode==='invalid_schedule'?'bad':'2026-11-23T23:00:00Z'};
 const db={from(t:string){let write:any=null;const q:any={select(){return q;},eq(){return q;},update(v:any){write=v;writes.push(v);return q;},single(){return q;},then(resolve:any,reject:any){if(t==='system_config')return Promise.resolve(resolve({data:cfg,error:mode==='config_error'?{}:null}));if(!write)return Promise.resolve(resolve({data:[control],error:null}));if(write.today_spend_cents!=null&&mode==='spend_save_throw')return Promise.reject(Error('private database')).then(resolve,reject);return Promise.resolve(resolve({data:{id:'qa'},error:(write.today_spend_cents!=null&&mode==='spend_save_error')||(write.status==='paused'&&mode==='pause_receipt_error')?{}:null}));}};return q;}};
 const env:Record<string,string>={GOOGLE_ADS_CUSTOMER_ID:'685-140-9318',GOOGLE_MARKETING_CLIENT_ID:'client',GOOGLE_MARKETING_CLIENT_SECRET:'secret',GOOGLE_MARKETING_REFRESH_TOKEN:'refresh',META_AD_ACCOUNT_ID:'111',META_MARKETING_ACCESS_TOKEN:'private-token',META_GRAPH_API_VERSION:'v25.0'};
 let metaStatus='ACTIVE';
 const response=await handleAdvertisingSafety(new Request('https://example.invalid',{method:'POST'}),{authorizeServiceRole:async()=>false,authorizeWebhook:async()=>mode==='auth'?new Response('Unauthorized',{status:401}):null,createClient:()=>db,env:(k:string)=>env[k],now:()=>Date.parse('2026-11-23T15:00:00Z'),fetcher:async(url:any,init:any)=>{
  calls.push({url:String(url),init});assert(!String(url).includes('stripe'),'no payments');if(String(url).includes('oauth2'))return Response.json({access_token:'access',scope:'https://www.googleapis.com/auth/adwords'});
  if(String(url).includes('facebook') && init.method!=='POST'){
   const path=new URL(String(url)).pathname;
   if(path.endsWith('/act_111'))return Response.json({id:'act_111',account_id:'111',account_status:1,currency:'USD',timezone_name:'America/New_York'});
   if(path.endsWith('/222'))return Response.json({id:'222',account_id:'111',status:metaStatus});
   if(path.endsWith('/adsets'))return Response.json({data:[{id:'333',account_id:'111',campaign_id:'222',status:'ACTIVE',daily_budget:'500',end_time:control.auto_pause_at}]});
  }
  if(String(url).includes('googleAds:search')||String(url).includes('/insights')){
   if(['tracking_error','meta_tracking_error'].includes(mode))return Response.json({error:'private-token'},{status:503});
   if(mode==='invalid_json')return new Response('invalid');
   if(mode==='missing_metric')return Response.json({results:[{metrics:{}}]});
   return Response.json({results:[{metrics:{costMicros:mode==='within'?'1000000':'12000000'}}],data:[{spend:'12'}]});
  }
  if(mode==='pause_denied')return Response.json({error:'private-token'},{status:403});
  if(['unconfirmed_pause','meta_unconfirmed'].includes(mode))return Response.json({});
  if(String(url).includes('facebook'))metaStatus='PAUSED';
  assert(!init.headers['developer-token'],'no retired developer token');return String(url).includes('facebook')?Response.json({success:true}):Response.json({results:[{resourceName:'customers/6851409318/campaigns/222'}]});
 }} as never);
 const result=await response.text();assert(!result.includes('private-token'),'no provider token/error leakage');
 if(['auth','off','config_error'].includes(mode))assert(calls.length===0,'gate before external calls');
 if(mode==='within')assert(result.includes('within_limits')&&!writes.some(w=>w.status==='paused'),'valid under-cap stays active');
 if(['tracking_error','missing_metric','invalid_json','meta_tracking_error'].includes(mode))assert(!writes.some(w=>w.today_spend_cents!=null),'unknown spending never recorded as zero');
 if(['global_off','cap','tracking_error','missing_metric','invalid_json','spend_save_error','spend_save_throw','invalid_schedule','meta_tracking_error'].includes(mode))assert(writes.some(w=>w.status==='paused'),'safety issue attempts confirmed pause');
 if(['pause_denied','unconfirmed_pause','meta_unconfirmed','invalid_id'].includes(mode))assert(!writes.some(w=>w.status==='paused')&&response.status===503,'no false pause success');
 if(mode==='pause_receipt_error')assert(response.status===503&&result.includes('pause_confirmed_receipt_failed'),'confirmed external pause but failed DB receipt is distinct');
});
