import {checkGoogleAdsReadAccess,googleAdsCustomerId,googleAdsReadHeaders} from '../functions/_shared/google-ads-read.ts';
const assert=(v:unknown,m:string)=>{if(!v)throw Error(m);};
const config:Record<string,string>={GOOGLE_ADS_CUSTOMER_ID:'123-456-7890',GOOGLE_ADS_DEVELOPER_TOKEN:' private-dev ',GOOGLE_MARKETING_CLIENT_ID:'private-client',GOOGLE_MARKETING_CLIENT_SECRET:'private-secret',GOOGLE_MARKETING_REFRESH_TOKEN:'private-refresh'};
Deno.test('Google Ads IDs accept normal display formatting and reject unrelated characters',()=>{
 assert(googleAdsCustomerId(' 123-456-7890 ')==='1234567890','display ID');
 for(const x of ['abc1234567890','123','12-34567890','12345678901'])assert(googleAdsCustomerId(x)===null,'invalid ID');
 const h=googleAdsReadHeaders(k=>({...config,GOOGLE_ADS_LOGIN_CUSTOMER_ID:'999-888-7777'}[k]),'token');assert(h['login-customer-id']==='9998887777','manager ID normalized');assert(!('developer-token' in h),'retired token omitted');
});
for(const mode of ['missing_ads','scope_missing','scope_unknown','oauth_failure','selected_account','wrong_account','invalid_id','provider_failure'])Deno.test('Google Ads read access: '+mode,async()=>{
 const cfg={...config};delete cfg.GOOGLE_ADS_DEVELOPER_TOKEN;if(mode==='missing_ads'){delete cfg.GOOGLE_ADS_CUSTOMER_ID;delete cfg.GOOGLE_ADS_DEVELOPER_TOKEN;}if(mode==='invalid_id')cfg.GOOGLE_ADS_CUSTOMER_ID='bad-id';let requests=0;
 const result=await checkGoogleAdsReadAccess(async(url:any,init:any)=>{requests++;const u=String(url);assert(!u.includes(':mutate')&&!u.includes('private-'),'no mutate or URL secrets');if(u.includes('oauth2'))return Response.json(mode==='oauth_failure'?{error:'private-provider-text'}:{access_token:'private-access',...(mode==='scope_unknown'?{}:{scope:mode==='scope_missing'?'https://www.googleapis.com/auth/analytics.readonly':'https://www.googleapis.com/auth/adwords'})},{status:mode==='oauth_failure'?400:200});assert(u.includes('/customers/1234567890/googleAds:search'),'normalized selected account');assert(JSON.parse(init.body).query.includes('FROM customer LIMIT 1'),'one account read');return Response.json(mode==='provider_failure'?{error:{message:'private-provider-text'}}:{results:[{customer:{id:mode==='wrong_account'?'9999999999':'1234567890',currencyCode:'USD',timeZone:'America/New_York'}}]},{status:mode==='provider_failure'?403:200});},k=>cfg[k]);
 assert(!JSON.stringify(result).includes('private-'),'no token/raw error leak');
 assert(requests===(['missing_ads','scope_missing','oauth_failure','invalid_id'].includes(mode)?1:2),'missing prerequisites prevent Ads call');
 if(mode==='selected_account')assert(result.some(v=>v.check==='selected_account_read'&&v.passed),'exact account verified');
 if(mode==='wrong_account')assert(result.some(v=>v.check==='selected_account_read'&&!v.passed),'wrong account not connected');
 if(mode==='scope_missing')assert(result.some(v=>v.reason==='adwords_scope_missing_no_permission_change'),'missing Ads permission surfaced');
});
