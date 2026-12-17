// @vitest-environment node
import {beforeEach,expect,it,vi} from 'vitest';
import {campaignCostPage} from './campaign-cost-page';
const mocks=vi.hoisted(()=>({auth:vi.fn(),admin:vi.fn(),audit:vi.fn(),revalidate:vi.fn(),upsert:vi.fn(),rpc:vi.fn()}));
vi.mock('@/lib/server/office-auth',()=>({requireOfficeUser:mocks.auth}));
vi.mock('@/lib/server/supabase-admin',()=>({getSupabaseAdmin:mocks.admin}));
vi.mock('next/navigation',()=>({redirect:path=>{throw Error(`REDIRECT:${path}`);}}));
vi.mock('next/cache',()=>({revalidatePath:mocks.revalidate}));
vi.mock('./shared',()=>({audit:mocks.audit,clean:(value,limit)=>String(value??'').trim().slice(0,limit),money:value=>Number(value)}));
vi.mock('@/lib/server/office/growth-experiments',()=>({}));
vi.mock('@/lib/server/office/marketing-recommendations',()=>({}));
import {saveCampaignAdSpend} from './growth-actions';
const ledger=new Map();
function form(page='/game-show',amount='100'){
 const f=new FormData();Object.entries({spend_date:'2030-01-02',utm_source:'google',utm_medium:'cpc',utm_campaign:'qa-page-match',amount,notes:'FICTIONAL QA'}).forEach(([k,v])=>f.set(k,v));if(page!==null)f.set('landing_page',page);return f;
}
beforeEach(()=>{
 vi.clearAllMocks();ledger.clear();mocks.auth.mockResolvedValue({email:'owner@example.invalid'});
 mocks.rpc.mockImplementation((_name,{p_kind,p_value})=>Promise.resolve({data:p_kind==='medium'&&p_value==='cpc'?'paid':p_value,error:null}));
 mocks.upsert.mockImplementation((row,{onConflict})=>{const key=onConflict.split(',').map(k=>row[k]).join('|');ledger.set(key,{...row});return Promise.resolve({error:null});});
 mocks.admin.mockReturnValue({rpc:mocks.rpc,from:table=>{expect(table).toBe('campaign_ad_spend');return {upsert:mocks.upsert};}});
});
it.each(['/', '/game-show','/Case-Sensitive/','/offers/team%20event'])('preserves an exact tracked pathname: %s',page=>{expect(campaignCostPage(page)).toBe(page);});
it.each([null,undefined,'','all','*','https://www.teamtastic.events/game-show','//other.invalid/game-show','/game-show?utm_source=google','/game-show#booking','/a b','/a\\b','/a\nb','/a/../b','/%2e%2e/b','/'+ 'x'.repeat(500)])('rejects a page that cannot match the pathname: %s',page=>{expect(campaignCostPage(page)).toBeNull();});
it.each([null,'','all','*','https://example.invalid/game-show','//other.invalid/a','/game-show?utm_campaign=qa','/game-show#x','/a/../b','/'+ 'x'.repeat(500)])('server rejects invalid pages before any database or audit write: %s',async page=>{
 await expect(saveCampaignAdSpend(form(page))).rejects.toThrow('REDIRECT:/office/roi?error=invalid_landing_page');expect(mocks.auth).toHaveBeenCalledOnce();expect(mocks.admin).not.toHaveBeenCalled();expect(mocks.upsert).not.toHaveBeenCalled();expect(mocks.audit).not.toHaveBeenCalled();
});
it('saves the exact normalized campaign/page key and USD cost without broadening it to all pages',async()=>{
 await expect(saveCampaignAdSpend(form('/Case-Sensitive/'))).rejects.toThrow('REDIRECT:/office/roi?success=spend_saved');
 expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({spend_date:'2030-01-02',utm_source:'google',utm_medium:'paid',utm_campaign:'qa-page-match',landing_page:'/Case-Sensitive/',spend_cents:10000,currency:'usd'}),{onConflict:'spend_date,utm_source,utm_medium,utm_campaign,landing_page'});
 expect(ledger.size).toBe(1);expect(mocks.audit).toHaveBeenCalledOnce();expect(mocks.revalidate).toHaveBeenCalledWith('/office/roi');
});
it('replaces the same entry while keeping costs for different pages separate and legacy rows unchanged',async()=>{
 const old={landing_page:'all',spend_cents:4000};ledger.set('legacy',old);
 for(const [page,amount] of [['/game-show','100'],['/game-show','125'],['/pricing','25']])await expect(saveCampaignAdSpend(form(page,amount))).rejects.toThrow('success=spend_saved');
 const rows=[...ledger.entries()].filter(([key])=>key!=='legacy').map(([,row])=>row);
 expect(rows).toHaveLength(2);expect(rows.find(row=>row.landing_page==='/game-show').spend_cents).toBe(12500);expect(rows.reduce((sum,row)=>sum+row.spend_cents,0)).toBe(15000);expect(ledger.get('legacy')).toBe(old);
});
it('preserves authorization before validation and database access',async()=>{
 mocks.auth.mockRejectedValueOnce(Error('Denied'));
 await expect(saveCampaignAdSpend(form())).rejects.toThrow('Denied');expect(mocks.admin).not.toHaveBeenCalled();expect(mocks.upsert).not.toHaveBeenCalled();
});
it('does not report a failed save as success',async()=>{
 mocks.upsert.mockResolvedValueOnce({error:{message:'fictional save failure'}});
 await expect(saveCampaignAdSpend(form())).rejects.toThrow('REDIRECT:/office/roi?error=spend_save_failed');expect(mocks.revalidate).not.toHaveBeenCalled();
});
