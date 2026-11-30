import {checkGoogleAdsReadAccess,readGoogleAdsCampaignInventory} from "../_shared/google-ads-read.ts";
import {readMetaAdsInventory} from "../_shared/meta-ads-read.js";
import {fetchWebsiteNews,NewsCooldown,NewsUnavailable} from "../_shared/news-provider.ts";
import {authorizeWebhook,serviceClient} from "../_shared/runtime.ts";
const ALLOWED=["apollo","resend","gdelt","reddit","gmail","ai","ads","google_ads","google_ads_campaigns","meta_ads_campaigns"];
type Result={provider:string;check:string;http?:number|null;passed?:boolean;reason?:string;[key:string]:unknown};
export async function handleProviderAccess(request:Request,deps={authorize:authorizeWebhook,createClient:serviceClient,fetcher:fetch,env:(name:string)=>Deno.env.get(name)}) {
 const denied=await deps.authorize(request,"APOLLO_DISCOVERY_WEBHOOK_SECRET");if(denied)return denied;
 const body=await request.json().catch(()=>null);const providers=body?.providers;
 if(!Array.isArray(providers)||!providers.length||providers.some(p=>typeof p!=="string"||!ALLOWED.includes(p)))return Response.json({error:"explicit_readonly_provider_list_required",stripe:"not_supported"},{status:400});
 const db=deps.createClient();const {data:cfg,error}=await db.from("system_config").select("prospecting_from_email,organic_reddit_commercial_approval_confirmed").eq("id",true).single();
 if(error||!cfg)return Response.json({error:"provider_config_unavailable"},{status:503});
 const results:Result[]=[];
 function errorCode(payload:any,fallback:string){const code=payload?.detail?.status||payload?.error?.type;return ["missing_permissions","insufficient_permissions","invalid_api_key","authentication_error","authorization_error","quota_exceeded","insufficient_credits","invalid_request_error"].includes(code)?code:fallback;}
 const headers=(key:string)=>({Authorization:`Bearer ${key}`,Accept:"application/json"});
 async function api(url:string,init:RequestInit={}){const r=await deps.fetcher(url,{...init,redirect:"error",signal:AbortSignal.timeout(15000)});const body=await r.json().catch(()=>null);return{http:r.status,ok:r.ok,body};}
 async function check(provider:string,name:string,run:()=>Promise<Record<string,unknown>>){try{results.push({provider,check:name,...await run()});}catch{results.push({provider,check:name,passed:false,reason:"provider_request_failed_or_timed_out"});}}
 for(const provider of [...new Set(providers)]){
  if(provider==="apollo"){
   const key=deps.env("APOLLO_API_KEY");if(!key){results.push({provider,check:"credentials",reason:"hosted_key_missing",passed:false});continue;}
   const h={"x-api-key":key,Accept:"application/json","Content-Type":"application/json","Cache-Control":"no-cache"};
   await check(provider,"authentication",async()=>{const r=await api("https://api.apollo.io/api/v1/auth/health",{headers:h});return{http:r.http,passed:r.ok&&r.body?.is_logged_in===true};});
   await check(provider,"owned_company_zero_credit_search",async()=>{const url=new URL("https://api.apollo.io/api/v1/mixed_people/api_search");url.searchParams.append("q_organization_domains_list[]","teamtastic.events");url.searchParams.set("page","1");url.searchParams.set("per_page","1");const r=await api(url.toString(),{method:"POST",headers:h,body:"{}"});return{http:r.http,passed:r.ok&&Array.isArray(r.body?.people),requested_max:1,returned_count:Array.isArray(r.body?.people)?r.body.people.length:null,credits_consumed:0,contacts_saved:0};});
   await check(provider,"enrichment_endpoint_usage_access",async()=>{const r=await api("https://api.apollo.io/api/v1/usage_stats/api_usage_stats",{method:"POST",headers:h,body:JSON.stringify({endpoints:["api/v1/people/bulk_match"]})});return{http:r.http,passed:r.ok,endpoint_usage_read_only:true,enrichment_executed:false};});
   await check(provider,"credit_balance_read_access",async()=>{const r=await api("https://api.apollo.io/api/v1/usage_stats/credit_usage_stats",{method:"POST",headers:h,body:"{}"});const balance=r.body?.credit_usage_stats?.lead_credit;return{http:r.http,passed:r.ok,lead_credits_available:typeof balance?.left_over==="number"?balance.left_over:null,credits_consumed:0};});
  } else if(provider==="resend"){
   const key=deps.env("RESEND_API_KEY");if(!key){results.push({provider,check:"credentials",passed:false,reason:"hosted_key_missing"});continue;}
   await check(provider,"configured_sender_domain",async()=>{const domain=String(cfg.prospecting_from_email||"").replace(/.*</,"").replace(/>.*/,"").split("@")[1]?.toLowerCase();const r=await api("https://api.resend.com/domains?limit=100",{headers:headers(key)});const item=r.body?.data?.find((d:{name:string})=>d.name===domain);return{http:r.http,passed:r.ok&&item?.status==="verified",sender_domain:domain||null,domain_status:item?.status||null,emails_sent:0};});
  } else if(provider==="gdelt"){
   try {const u=new URL("https://api.gdeltproject.org/api/v2/doc/doc");for(const[k,v]of Object.entries({query:'"Teamtastic" sourcelang:english',mode:"artlist",format:"json",sort:"datedesc",timespan:"7d",maxrecords:"1"}))u.searchParams.set(k,v);const r=await fetchWebsiteNews(db,u,Date.now()+30000,deps.fetcher,true);const b=await r.json();results.push({provider,check:"owned_company_public_news_query",http:r.status,passed:Array.isArray(b?.articles),returned_count:Array.isArray(b?.articles)?b.articles.length:null,signals_saved:0});}
   catch(error){results.push({provider,check:"owned_company_public_news_query",passed:false,...(error instanceof NewsCooldown?{http:error.http,reason:error instanceof NewsUnavailable?"provider_unavailable":"provider_cooldown",retry_at:error.retryAt}:{reason:"news_provider_or_cooldown_failure"}),signals_saved:0});}
  } else if(provider==="reddit"){
   // Credential presence is not commercial approval; never probe around this gate.
   results.push({provider,check:"commercial_access_gate",passed:false,reason:cfg.organic_reddit_commercial_approval_confirmed?"approved_source_test_requires_separate_request":"commercial_approval_not_confirmed",credentials_configured:Boolean(deps.env("REDDIT_CLIENT_ID")&&deps.env("REDDIT_CLIENT_SECRET")),requests_made:0});
  } else if(provider==="gmail"){
   const client=deps.env("GMAIL_CLIENT_ID"),secret=deps.env("GMAIL_CLIENT_SECRET"),refresh=deps.env("GMAIL_REFRESH_TOKEN");
   if(!client||!secret||!refresh){results.push({provider,check:"credentials",passed:false,reason:"hosted_credentials_missing"});continue;}
   await check(provider,"oauth_and_mailbox_identity",async()=>{const t=await api("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:client,client_secret:secret,refresh_token:refresh,grant_type:"refresh_token"})});if(!t.ok||!t.body?.access_token)return{http:t.http,passed:false,reason:"oauth_refresh_failed"};const r=await api("https://gmail.googleapis.com/gmail/v1/users/me/profile",{headers:headers(t.body.access_token)});const expected=deps.env("GMAIL_MAILBOX");return{http:r.http,passed:r.ok&&Boolean(r.body?.emailAddress)&&(!expected||expected.toLowerCase()===r.body.emailAddress.toLowerCase()),mail_read_or_sent:false};});
  } else if(provider==="ai"){
   for(const [service,keyName,url]of [["openai","OPENAI_API_KEY","https://api.openai.com/v1/models"],["elevenlabs","ELEVENLABS_API_KEY","https://api.elevenlabs.io/v1/user/subscription"]]){
    const key=deps.env(keyName);if(!key){results.push({provider:service,check:"account_read_access",passed:false,reason:"hosted_key_missing"});continue;}
    await check(service,"account_read_access",async()=>{const r=await api(url,{headers:service==="elevenlabs"?{"xi-api-key":key}:headers(key)});return{http:r.http,passed:r.ok,reason:r.ok?undefined:errorCode(r.body,"account_read_denied"),generation_performed:false};});
   }
   const voiceKey=deps.env("ELEVENLABS_API_KEY");
   if(voiceKey)await check("elevenlabs","model_read_access",async()=>{const r=await api("https://api.elevenlabs.io/v1/models",{headers:{"xi-api-key":voiceKey}});return{http:r.http,passed:r.ok&&Array.isArray(r.body),reason:r.ok?undefined:errorCode(r.body,"models_read_denied"),generation_performed:false};});
  } else if(provider==="meta_ads_campaigns"){
   await check('meta_ads','configured_account_inventory',()=>readMetaAdsInventory(deps.fetcher,deps.env));
  } else if(provider==="google_ads_campaigns"){
   await check('google_ads','campaign_inventory',()=>readGoogleAdsCampaignInventory(deps.fetcher,deps.env));
  } else if(provider==="google_ads"){
   results.push(...await checkGoogleAdsReadAccess(deps.fetcher,deps.env));
  } else if(provider==="ads"){
   // Setup-only reads; no campaign, budget, pause or activation operations exist here.
   results.push(...await checkGoogleAdsReadAccess(deps.fetcher,deps.env));
   // Match the existing Website marketing adapter when no override is configured.
   const token=deps.env("META_MARKETING_ACCESS_TOKEN"),version=deps.env("META_GRAPH_API_VERSION")||"v21.0";
   if(!token||!/^v\d+\.\d+$/.test(version||""))results.push({provider:"meta_ads",check:"hosted_configuration",credentials_configured:Boolean(token),version_configured:Boolean(version),reason:"token_or_api_version_missing",requests_made:0});
   else await check("meta_ads","ad_accounts_read_access",async()=>{const r=await api(`https://graph.facebook.com/${version}/me/adaccounts?fields=id,account_status&limit=1`,{headers:headers(token)});return{http:r.http,passed:r.ok&&Array.isArray(r.body?.data),accounts_returned:Array.isArray(r.body?.data)?r.body.data.length:null,error_code:typeof r.body?.error?.code==="number"?r.body.error.code:null,ad_mutations:0};});
   const account=deps.env("META_AD_ACCOUNT_ID")?.replace(/^act_/,"");
   if(token&&/^v\d+\.\d+$/.test(version)&&/^\d+$/.test(account||""))await check("meta_ads","configured_account_spend_read",async()=>{const r=await api(`https://graph.facebook.com/${version}/act_${account}/insights?fields=spend,clicks,impressions&level=campaign&date_preset=last_7d&limit=1`,{headers:headers(token)});const rows=r.body?.data;return{http:r.http,passed:r.ok&&Array.isArray(rows),rows_returned:Array.isArray(rows)?rows.length:null,numeric_metrics_valid:Array.isArray(rows)?rows.every((row:any)=>["spend","clicks","impressions"].every(k=>row[k]!=null&&Number.isFinite(Number(row[k])))):null,nonempty_spend_data:Array.isArray(rows)&&rows.length>0,error_code:typeof r.body?.error?.code==="number"?r.body.error.code:null,ad_mutations:0};});
   else results.push({provider:"meta_ads",check:"configured_account_spend_read",passed:false,reason:"configured_account_or_token_missing",requests_made:0});
  }
 }
 const summary={checked_at:new Date().toISOString(),read_only:true,provider_pacing_state_updated:providers.includes("gdelt"),results,stripe:"not_called",enrichment_executed:false,external_messages:0,prospect_records_saved:0};
 const saved=await db.from("agent_log").insert({agent_name:"website-provider-access",action:"live_readonly_checks",outcome:"completed",decision:summary});
 if(saved.error)return Response.json({error:"provider_evidence_save_failed",...summary},{status:503});
 return Response.json(summary);
}
