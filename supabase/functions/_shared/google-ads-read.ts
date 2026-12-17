import { googleAdsReadError } from "./google-ads-error.ts";
// Cloud-project API approval replaced developer tokens in September 2026.
// Reporting and diagnostics only: no mutate, budget, pause or activation calls.
export const GOOGLE_ADS_API_VERSION = 'v25';
type Env=(name:string)=>string|undefined;
export function googleAdsCustomerId(value:string|undefined){
 const raw=value?.trim()||'';
 return /^(?:\d{10}|\d{3}-\d{3}-\d{4})$/.test(raw)?raw.replaceAll('-',''):null;
}
export function googleAdsSetup(env:Env){
 const required=['GOOGLE_ADS_CUSTOMER_ID','GOOGLE_MARKETING_CLIENT_ID','GOOGLE_MARKETING_CLIENT_SECRET','GOOGLE_MARKETING_REFRESH_TOKEN'];
 const missing=required.filter(k=>!env(k)?.trim());
 const invalid=['GOOGLE_ADS_CUSTOMER_ID','GOOGLE_ADS_LOGIN_CUSTOMER_ID'].filter(k=>env(k)?.trim()&&!googleAdsCustomerId(env(k)));
 return{missing_settings:missing,invalid_settings:invalid,credentials_configured:missing.length===0&&invalid.length===0,manager_id_configured:Boolean(env('GOOGLE_ADS_LOGIN_CUSTOMER_ID')?.trim())};
}
export async function googleAdsOAuth(fetcher:typeof fetch,env:Env){
 const names=['GOOGLE_MARKETING_CLIENT_ID','GOOGLE_MARKETING_CLIENT_SECRET','GOOGLE_MARKETING_REFRESH_TOKEN'];
 if(names.some(k=>!env(k)?.trim()))throw Error('google_marketing_credentials_missing');
 const r=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env(names[0])!.trim(),client_secret:env(names[1])!.trim(),refresh_token:env(names[2])!.trim(),grant_type:'refresh_token'}),redirect:'error',signal:AbortSignal.timeout(15000)});
 const b=await r.json().catch(()=>null);
 if(!r.ok||typeof b?.access_token!=='string'||!b.access_token)throw Error(`google_marketing_token_${r.status}`);
 return{token:b.access_token as string,http:r.status,ads_scope:typeof b.scope==='string'?b.scope.split(/\s+/).includes('https://www.googleapis.com/auth/adwords'):null};
}
export function googleAdsReadHeaders(env:Env,token:string){
 const setup=googleAdsSetup(env);if(setup.missing_settings.length)throw Error('google_ads_configuration_missing');if(setup.invalid_settings.length)throw Error('google_ads_customer_id_invalid');
 const headers:Record<string,string>={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
 const manager=googleAdsCustomerId(env('GOOGLE_ADS_LOGIN_CUSTOMER_ID'));if(manager)headers['login-customer-id']=manager;
 return headers;
}
export async function checkGoogleAdsReadAccess(fetcher:typeof fetch,env:Env){
 const setup=googleAdsSetup(env),results:any[]=[{provider:'google_ads',check:'hosted_configuration',...setup,requests_made:0}];
 let oauth;
 try{oauth=await googleAdsOAuth(fetcher,env);results.push({provider:'google_ads',check:'oauth_refresh',passed:true,http:oauth.http,ads_scope_present:oauth.ads_scope});}
 catch{results.push({provider:'google_ads',check:'oauth_refresh',passed:false,reason:'oauth_missing_or_refresh_failed'});return results;}
 if(oauth.ads_scope===false){results.push({provider:'google_ads',check:'ads_authorization_scope',passed:false,reason:'adwords_scope_missing_no_permission_change'});return results;}
 if(!setup.credentials_configured)return results;
 // Reading the exact selected account proves more than listing accessible accounts.
 const customer=googleAdsCustomerId(env('GOOGLE_ADS_CUSTOMER_ID'));
 try{
  const r=await fetcher(`https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${customer}/googleAds:search`,{method:'POST',headers:googleAdsReadHeaders(env,oauth.token),body:JSON.stringify({query:'SELECT customer.id, customer.currency_code, customer.time_zone FROM customer LIMIT 1'}),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok){results.push({provider:'google_ads',check:'selected_account_read',http:r.status,passed:false,reason:(await googleAdsReadError(r)).message,ad_mutations:0});return results;}
  const b=await r.json().catch(()=>null);const rows=b?.results;
  results.push({provider:'google_ads',check:'selected_account_read',http:r.status,passed:r.ok&&Array.isArray(rows)&&rows.length===1&&String(rows[0]?.customer?.id)===customer,account_currency:r.ok&&/^[A-Z]{3}$/.test(rows?.[0]?.customer?.currencyCode||'')?rows[0].customer.currencyCode:null,account_time_zone:r.ok&&typeof rows?.[0]?.customer?.timeZone==='string'?rows[0].customer.timeZone:null,ad_mutations:0});
 }catch{results.push({provider:'google_ads',check:'selected_account_read',passed:false,reason:'account_read_failed_or_timed_out',ad_mutations:0});}
 return results;
}

export async function readGoogleAdsCampaignInventory(fetcher:typeof fetch,env:Env){
 const setup=googleAdsSetup(env);if(!setup.credentials_configured)return{passed:false,reason:'configuration_incomplete',...setup,mappings_saved:0};
 const oauth=await googleAdsOAuth(fetcher,env);if(oauth.ads_scope!==true)return{passed:false,reason:'ads_scope_unverified',mappings_saved:0};
 const customer=googleAdsCustomerId(env('GOOGLE_ADS_CUSTOMER_ID'));
 const r=await fetcher(`https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${customer}/googleAds:search`,{method:'POST',headers:googleAdsReadHeaders(env,oauth.token),body:JSON.stringify({query:"SELECT customer.id, customer.currency_code, customer.time_zone, campaign.id, campaign.name, campaign.status, campaign.campaign_budget, campaign_budget.id, campaign_budget.amount_micros, campaign_budget.explicitly_shared, campaign_budget.reference_count FROM campaign WHERE campaign.status != 'REMOVED' LIMIT 10"}),redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)return{passed:false,http:r.status,reason:(await googleAdsReadError(r)).message,mappings_saved:0};
 const b=await r.json().catch(()=>null);
 if(!b||typeof b!=='object'||(b.results!=null&&!Array.isArray(b.results)))return{passed:false,http:r.status,reason:'campaign_inventory_read_failed',mappings_saved:0};
 const rows=b.results||[];
 if(rows.length>10||rows.some((v:any)=>String(v.customer?.id)!==customer))return{passed:false,reason:'unexpected_inventory_account_or_bound',mappings_saved:0};
 return{passed:true,http:r.status,requires_owner_review:true,mappings_saved:0,more_results:Boolean(b.nextPageToken)||rows.length===10,campaigns:rows.map((v:any)=>({campaign_id:String(v.campaign?.id||''),name:String(v.campaign?.name||'').slice(0,250),status:v.campaign?.status||null,budget_id:v.campaignBudget?.id?String(v.campaignBudget.id):null,daily_budget_micros:v.campaignBudget?.amountMicros??null,shared_budget:typeof v.campaignBudget?.explicitlyShared==='boolean'?v.campaignBudget.explicitlyShared:null,budget_reference_count:v.campaignBudget?.referenceCount??null,currency:v.customer?.currencyCode||null,time_zone:v.customer?.timeZone||null}))};
}
