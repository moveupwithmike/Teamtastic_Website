// @vitest-environment node
import {beforeEach,expect,it,vi} from 'vitest';
import {createSupabaseAdminMock} from '@/test/supabase-admin-mock';
const {state,owner}=vi.hoisted(()=>({state:{db:null,writes:[]},owner:vi.fn()}));
vi.mock('server-only',()=>({}));
vi.mock('@/lib/server/office-auth',()=>({requireOfficeUser:owner}));
vi.mock('@/lib/server/supabase-admin',()=>({getSupabaseAdmin:()=>state.db}));
vi.mock('next/navigation',()=>({redirect:path=>{throw Error('redirect:'+path)}}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));
vi.mock('./shared',()=>({audit:vi.fn(),clean:(v,n)=>String(v??'').trim().slice(0,n)}));
import {createSocialAccount,updateSocialAccount,updateSocialConfig} from './social-accounts';
import {createVoiceEntry,updateVoiceEntry} from './voice-actions';
import {platformStatus,publishToPlatform} from './social-publishers';
function form(values){const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,String(v));return f;}
beforeEach(()=>{state.writes=[];owner.mockResolvedValue({email:'owner@example.invalid'});state.db=createSupabaseAdminMock({tables:new Proxy({}, {get:(_,table)=>({calls})=>{const op=calls.find(x=>['insert','update'].includes(x.method));if(op)state.writes.push({table,method:op.method,payload:op.args[0]});return {data:{id:'qa',platform:'linkedin',status:'connected',requires_manual_post:false,credentials:{},body:'Original copy',enabled:true,approved_by:'owner@example.invalid',approved_at:'2026-01-01'},error:null};}})});});
it.each([['organization','company_page'],['person','personal_profile']])('maps the old %s form type to the installed schema',async(input,expected)=>{
 await expect(createSocialAccount(form({platform:'linkedin',account_name:'EDDY QA destination',account_type:input,requires_manual_post:'on'}))).rejects.toThrow('success=created');
 expect(state.writes[0].payload).toMatchObject({account_type:expected,status:'disconnected',credentials:{},write_enabled:false,requires_manual_post:true});
});
it('saves unchecked published gate controls as off',async()=>{
 await expect(updateSocialConfig(form({linkedin_write_enabled_present:'1',social_master_enabled_present:'1'}))).rejects.toThrow('success=updated');
 expect(state.writes[0].payload).toEqual({linkedin_write_enabled:false,social_master_enabled:false});
});
it('can turn off both account checkboxes without changing other accounts',async()=>{
 await expect(updateSocialAccount(form({id:'qa',write_enabled_present:'1',requires_manual_post_present:'1'}))).rejects.toThrow('success=updated');
 expect(state.writes[0].payload).toEqual({write_enabled:false,requires_manual_post:false});
});
it('stores review-only wording without approval evidence',async()=>{
 await expect(createVoiceEntry(form({kind:'fact',body:'EDDY QA review wording',enabled:'off'}))).rejects.toThrow('success=created');
 expect(state.writes[0].payload).toMatchObject({enabled:false,approved_by:null,approved_at:null});
});
it('invalidates approval after a body-only wording change',async()=>{
 await expect(updateVoiceEntry(form({id:'qa',body:'EDDY QA changed wording'}))).rejects.toThrow('success=updated');
 expect(state.writes[0].payload).toMatchObject({enabled:false,approved_by:null,approved_at:null});
});
it('changing matching tags invalidates approval and normalizes the central rules',async()=>{
 await expect(updateVoiceEntry(form({id:'qa',tags:'Audience:REMOTE, channel:linkedin, audience:remote'}))).rejects.toThrow('success=updated');
 expect(state.writes[0].payload).toMatchObject({tags:['audience:remote','channel:linkedin'],enabled:false,approved_by:null,approved_at:null});
});
it('allows explicit approval for draft generation',async()=>{
 await expect(updateVoiceEntry(form({id:'qa',body:'EDDY QA reviewed wording',enabled:'on'}))).rejects.toThrow('success=updated');
 expect(state.writes[0].payload).toMatchObject({enabled:true,approved_by:'owner@example.invalid'});
});
it('rejects empty edited wording before writing',async()=>{
 await expect(updateVoiceEntry(form({id:'qa',body:'  '}))).rejects.toThrow('error=incomplete');expect(state.writes).toEqual([]);
});
it('a manual draft destination blocks provider publishing even if all other switches are on',async()=>{
 const account={platform:'linkedin',requires_manual_post:true,write_enabled:true,status:'connected',provider_id:'qa',credentials:{access_token:'qa-token'}};
 const config={social_master_enabled:true,linkedin_write_enabled:true};const fetchImpl=vi.fn();
 expect(platformStatus({platform:'linkedin',account,config})).toMatchObject({ready:false,reason:'social_manual_post'});
 await expect(publishToPlatform({item:{channel:'linkedin'},account,config,fetchImpl})).rejects.toMatchObject({code:'social_manual_post'});expect(fetchImpl).not.toHaveBeenCalled();
});
it('an explicitly manual item cannot use an automatic account',async()=>{
 const fetchImpl=vi.fn();await expect(publishToPlatform({item:{channel:'linkedin',requires_manual_post:true},account:{write_enabled:true,status:'connected'},config:{social_master_enabled:true,linkedin_write_enabled:true},fetchImpl})).rejects.toMatchObject({code:'social_manual_post'});expect(fetchImpl).not.toHaveBeenCalled();
});
it('requires owner access before setup writes',async()=>{
 owner.mockRejectedValueOnce(Error('unauthorized'));await expect(createVoiceEntry(form({kind:'fact',body:'QA'}))).rejects.toThrow('unauthorized');expect(state.writes).toEqual([]);
});
it('saves a manual review draft against a disconnected destination without enabling generation',async()=>{
 const {createSocialItem}=await import('./social-desk');
 state.db=createSupabaseAdminMock({tables:{social_accounts:{data:{id:'00000000-0000-4000-8000-000000001129',platform:'linkedin',account_name:'EDDY QA draft destination',destination:'https://example.invalid/qa',status:'disconnected',requires_manual_post:true,write_enabled:false,credentials:{}},error:null},distribution_items:({calls})=>{const op=calls.find(c=>c.method==='insert');if(op)state.writes.push({table:'distribution_items',payload:op.args[0]});return {data:{id:'qa-draft',status:'draft'},error:null};},distribution_item_events:{data:null,error:null}}});
 await expect(createSocialItem(form({channel:'linkedin',format:'text',title:'EDDY QA draft',hook:'EDDY QA hook',caption:'EDDY QA sample caption',cta:'Request an event quote.',target_page:'/about',platform_account_id:'00000000-0000-4000-8000-000000001129'}))).rejects.toThrow('success=created');
 const item=state.writes[0].payload;expect(item).toMatchObject({status:'draft',requires_manual_post:true,platform_account_id:'00000000-0000-4000-8000-000000001129',decision:{automatic_publishing:false}});expect(item.body_text).toContain(item.hook);expect(item.body_text).toContain(item.cta);
 expect(state.db.from.mock.calls.map(c=>c[0])).not.toContain('system_config');
 if(process.env.EDDY_BRAND_SETUP_PAYLOAD){const {writeFileSync}=await import('node:fs');writeFileSync(process.env.EDDY_BRAND_SETUP_PAYLOAD,JSON.stringify(item,null,2));}
});
