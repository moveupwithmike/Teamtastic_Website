// @vitest-environment node
import {expect,it,vi} from 'vitest';
import {createSupabaseAdminMock} from '@/test/supabase-admin-mock';
vi.mock('server-only',()=>({}));
import {buildVoiceContext} from './social-voice';
it('requires enabled and explicitly approved voice entries',async()=>{
 const db=createSupabaseAdminMock({tables:{social_voice_entries:{data:[{id:'qa',kind:'fact',body:'[EDDY QA] Fixture wording'}],error:null}}});
 const context=await buildVoiceContext(/** @type {any} */(db),{strict:true});expect(context.facts).toHaveLength(1);
 const query=db.from.mock.results[0].value;expect(query.eq).toHaveBeenCalledWith('enabled',true);expect(query.not).toHaveBeenCalledWith('approved_at','is',null);expect(query.not).toHaveBeenCalledWith('approved_by','is',null);
});
it('allows an empty optional Office context but blocks strict generation on read failure',async()=>{
 const db=createSupabaseAdminMock({tables:{social_voice_entries:{data:null,error:{message:'private database detail'}}}});
 expect((await buildVoiceContext(/** @type {any} */(db))).facts).toEqual([]);await expect(buildVoiceContext(/** @type {any} */(db),{strict:true})).rejects.toThrow('voice_context_unavailable');
});
