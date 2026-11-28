// @vitest-environment node
import { describe,it,expect,vi } from 'vitest';
import { activateMetaCampaign,pauseMetaCampaign,verifyMetaSafety,metaSafetySettings } from '../../../../supabase/functions/_shared/meta-ads-safety.js';
const now=Date.parse('2026-11-27T20:00:00Z');
const control={external_campaign_id:'222',external_budget_id:'333',daily_budget_cents:1000,hard_daily_cap_cents:1500,currency:'USD',time_zone:'America/New_York',auto_pause_at:'2026-11-28T05:00:00Z'};
const config={token:'qa-only-token',version:'v25.0',account:'111'};
function provider(mode='ok'){
 let status='PAUSED';
 return vi.fn(async(url,options)=>{
  const path=new URL(url).pathname;
  if(options.method==='POST'){
   const desired=options.body.get('status');
   if(mode==='pause_failure'&&desired==='PAUSED')throw Error('private-token');
   status=desired;
   if(['receipt','pause_failure'].includes(mode)&&desired==='ACTIVE')return Response.json({});
   if(mode==='readback'&&desired==='ACTIVE')status='PAUSED';
   return Response.json({success:true});
  }
  if(mode==='denied')return Response.json({error:{message:'private-token'}},{status:403});
  if(mode==='malformed')return new Response('bad json');
  if(path.endsWith('/act_111'))return Response.json({id:'act_111',account_id:'111',account_status:mode==='disabled'?2:1,currency:mode==='currency'?'EUR':'USD',timezone_name:mode==='timezone'?'UTC':'America/New_York'});
  if(path.endsWith('/222'))return Response.json({id:'222',account_id:mode==='owner'?'999':'111',status,daily_budget:mode==='cbo'?'1000':undefined,lifetime_budget:mode==='campaign_lifetime'?'1000':undefined});
  if(path.endsWith('/adsets')){
   const row={id:mode==='mapping'?'444':'333',account_id:mode==='adset_owner'?'999':'111',campaign_id:mode==='parent'?'444':'222',status:mode==='adset_paused'?'PAUSED':'ACTIVE',daily_budget:mode==='budget'?'2000':'1000',lifetime_budget:mode==='lifetime'?'1000':undefined,end_time:mode==='stop_missing'?undefined:mode==='stop_late'?'2026-11-29T05:00:00Z':mode==='stop_expired'?'2026-11-26T05:00:00Z':control.auto_pause_at};
   return Response.json({data:mode==='multiple'?[row,row]:[row],paging:mode==='paging'?{next:'https://example.invalid'}:undefined});
  }
  return Response.json({data:mode==='no_spend'?[]:[{spend:mode==='cap'?'15':mode==='bad_spend'?'NaN':mode==='fraction'?'1.001':'1.25'}]});
 });
}
describe('Meta campaign safety without real ad requests',()=>{
 it.each(['owner','disabled','currency','timezone','cbo','campaign_lifetime','mapping','adset_owner','parent','adset_paused','budget','lifetime','multiple','paging','stop_missing','stop_late','stop_expired','cap','bad_spend','fraction','denied','malformed'])('blocks %s before any write',async mode=>{
  const f=provider(mode);await expect(activateMetaCampaign(control,config,f,now)).rejects.toBeDefined();expect(f.mock.calls.some(([,o])=>o.method==='POST')).toBe(false);
 });
 it.each(['ok','no_spend'])('activates only the exact vetted campaign without budget/ad-set changes: %s',async mode=>{
  const f=provider(mode);expect(await activateMetaCampaign(control,config,f,now)).toMatchObject({campaign_id:'222',adset_id:'333',spend_cents:mode==='ok'?125:0});
  const writes=f.mock.calls.filter(([,o])=>o.method==='POST');expect(writes).toHaveLength(1);expect([...writes[0][1].body.keys()]).toEqual(['status']);expect(writes[0][0]).toBe('https://graph.facebook.com/v25.0/222');
  expect(f.mock.calls.every(([url,o])=>!url.includes(config.token)&&o.redirect==='error')).toBe(true);
 });
 it.each(['receipt','readback'])('pauses after uncertain %s',async mode=>{const f=provider(mode);await expect(activateMetaCampaign(control,config,f,now)).rejects.toMatchObject({code:'meta_status_unconfirmed'});expect(f.mock.calls.filter(([,o])=>o.method==='POST').map(([,o])=>o.body.get('status'))).toEqual(['ACTIVE','PAUSED']);});
 it('reports an unconfirmed recovery',async()=>{await expect(activateMetaCampaign(control,config,provider('pause_failure'),now)).rejects.toMatchObject({code:'meta_recovery_unconfirmed'});});
 it('will not pause a foreign campaign',async()=>{const f=provider('owner');await expect(pauseMetaCampaign(control,config,f)).rejects.toMatchObject({code:'meta_campaign_ownership_unverified'});expect(f.mock.calls.some(([,o])=>o.method==='POST')).toBe(false);});
 it('can stop an owned campaign despite invalid spending settings',async()=>{const f=provider('currency');await pauseMetaCampaign(control,config,f);expect(f.mock.calls.filter(([,o])=>o.method==='POST')).toHaveLength(1);});
 it.each([0,-1,NaN,1000.5])('rejects invalid local budgets %s before requests',async budget=>{const f=vi.fn();await expect(activateMetaCampaign({...control,daily_budget_cents:budget},config,f,now)).rejects.toBeDefined();expect(f).not.toHaveBeenCalled();});
 it('rejects bad configuration without coercing IDs',()=>{expect(()=>metaSafetySettings(k=>({META_MARKETING_ACCESS_TOKEN:'qa',META_GRAPH_API_VERSION:'v25.0',META_AD_ACCOUNT_ID:'bad111'})[k])).toThrow('meta_mapping_invalid');});
 it('requires active provider state for ongoing monitoring',async()=>{await expect(verifyMetaSafety(control,config,provider(),now)).rejects.toThrow('meta_campaign_budget_unsupported');});
});
