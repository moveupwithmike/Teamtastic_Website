// @vitest-environment node
import {expect,it} from 'vitest';
import {googleCampaignReport,metaCampaignReport} from '../../../../supabase/functions/_shared/advertising-report';
const google=()=>({customer:{id:'1234567890',currencyCode:'USD'},campaign:{id:'42',name:'QA campaign'},metrics:{costMicros:'5000000',clicks:'2',conversions:0,impressions:'100'}});
const meta=()=>({account_id:'123',account_currency:'USD',campaign_id:'42',campaign_name:'QA campaign',spend:'5.25',clicks:'2',impressions:'100',actions:[{action_type:'lead',value:'3'},{action_type:'omni_lead',value:'3'}]});
it('keeps provider currency and identity without claiming foreign money is USD',()=>{
 const g=google();g.customer.currencyCode='EUR';const row=googleCampaignReport({results:[g]},'1234567890').campaigns[0];expect(row).toMatchObject({campaign_id:'42',currency:'EUR',cost_amount:5,cost_usd:null});
 const m=meta();m.account_currency='CAD';expect(metaCampaignReport({data:[m]},'123').campaigns[0]).toMatchObject({currency:'CAD',spend_amount:5.25,spend_usd:null});
});
it('retains separate overlapping Meta action types and no invented results total',()=>{const row=metaCampaignReport({data:[meta()]},'123').campaigns[0];expect(row.results).toBeNull();expect(row.actions).toEqual([{action_type:'lead',value:3},{action_type:'omni_lead',value:3}]);});
it.each([undefined,null,'','not a number','0x10','1e3',-1,Infinity])('does not turn missing/invalid provider spending into zero: %s',value=>{
 const g=google();expect(()=>googleCampaignReport({results:[{...g,metrics:{...g.metrics,costMicros:value}}]},'1234567890')).toThrow();const m=meta();expect(()=>metaCampaignReport({data:[{...m,spend:value}]},'123')).toThrow();
});
it('preserves genuine zero and distinguishes empty activity from campaign inventory',()=>{const row=google();row.metrics.costMicros='0';expect(googleCampaignReport({results:[row]},'1234567890').campaigns[0].cost_amount).toBe(0);const empty=metaCampaignReport({data:[]},'123');expect(empty.campaigns).toEqual([]);expect(empty.coverage.scope).toContain('not campaign inventory');});
it('labels the bounded sample and paging instead of presenting partial results as complete',()=>{expect(googleCampaignReport({results:Array.from({length:20},google)},'1234567890').coverage.complete).toBe(false);expect(metaCampaignReport({data:[meta()],paging:{next:'https://provider.invalid/next'}},'123').coverage).toMatchObject({complete:false,has_more:true});});
it('rejects foreign accounts, unknown currency and malformed collections',()=>{
 expect(()=>googleCampaignReport({results:[google()]},'999')).toThrow('account_mismatch');const row=meta();row.account_currency='';expect(()=>metaCampaignReport({data:[row]},'123')).toThrow('currency_unverified');expect(()=>metaCampaignReport({},'123')).toThrow();expect(()=>googleCampaignReport({results:{}},'123')).toThrow();
});
