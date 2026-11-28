// @vitest-environment node
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {changeAdvertisingCampaignStatus} from './advertising-controls';
const env={...process.env};
const control={platform:'google_ads',external_campaign_id:'222',external_budget_id:'333',daily_budget_cents:1000,hard_daily_cap_cents:1500,currency:'USD',time_zone:'America/New_York'};
function provider(mode='ok'){
 return vi.fn(async(url,options)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'fake',scope:'https://www.googleapis.com/auth/adwords'});
  if(url.includes('googleAds:search'))return Response.json({results:[{customer:{id:mode==='owner'?'9999999999':'1234567890',currencyCode:mode==='currency'?'EUR':'USD',timeZone:mode==='timezone'?'UTC':'America/New_York'},campaign:{id:'222',status:'PAUSED',campaignBudget:'customers/1234567890/campaignBudgets/333'},campaignBudget:{id:'333',amountMicros:mode==='budget'?'20000000':'10000000',explicitlyShared:mode==='shared',referenceCount:mode==='refs'?2:1},metrics:{costMicros:mode==='cap'?'15000000':'0'}}]});
  const resource=JSON.parse(options.body).operations[0].update.resourceName;
  return Response.json(mode==='receipt'?{}:mode==='partial'?{partialFailureError:{}}:{results:[{resourceName:resource}]});
 });
}
beforeEach(()=>{Object.assign(process.env,{GOOGLE_ADS_CUSTOMER_ID:'1234567890',GOOGLE_MARKETING_CLIENT_ID:'fake',GOOGLE_MARKETING_CLIENT_SECRET:'fake',GOOGLE_MARKETING_REFRESH_TOKEN:'fake'});});
afterEach(()=>{process.env={...env};});
it.each(['owner','currency','timezone','budget','shared','refs','cap'])('blocks unsafe Google %s before mutations',async mode=>{
 const fetcher=provider(mode);await expect(changeAdvertisingCampaignStatus(control,'active',fetcher)).rejects.toBeDefined();expect(fetcher.mock.calls.some(([url])=>url.includes(':mutate'))).toBe(false);
});
it.each(['receipt','partial'])('does not accept unconfirmed Google %s',async mode=>{await expect(changeAdvertisingCampaignStatus(control,'paused',provider(mode))).rejects.toBeDefined();});
it('verifies exact Google ownership, budget and mutation receipts',async()=>{const fetcher=provider();expect(await changeAdvertisingCampaignStatus(control,'active',fetcher)).toMatchObject({status:'active'});expect(fetcher.mock.calls.filter(([url])=>url.includes(':mutate'))).toHaveLength(2);});
it.each([0,-1,NaN,1000.5])('blocks invalid activation budget %s without requests',async daily=>{const f=vi.fn();await expect(changeAdvertisingCampaignStatus({...control,daily_budget_cents:daily},'active',f)).rejects.toBeDefined();expect(f).not.toHaveBeenCalled();});
it('attempts a confirmed pause after an uncertain activation response',async()=>{
 const normal=provider();
 const f=vi.fn(async(url,options)=>url.includes('campaigns:mutate') && JSON.parse(options.body).operations[0].update.status==='ENABLED'?Response.json({}):normal(url,options));
 await expect(changeAdvertisingCampaignStatus(control,'active',f)).rejects.toMatchObject({code:'ad_provider_receipt_unconfirmed'});
 expect(f.mock.calls.some(([url,options])=>url.includes('campaigns:mutate') && JSON.parse(options.body).operations[0].update.status==='PAUSED')).toBe(true);
});
