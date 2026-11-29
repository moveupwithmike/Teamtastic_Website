// @vitest-environment node
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {beforeEach,it,expect,vi} from 'vitest';
import {createSupabaseAdminMock} from '@/test/supabase-admin-mock';
const {getOfficeDb}=vi.hoisted(()=>({getOfficeDb:vi.fn()}));
vi.mock('server-only',()=>({}));vi.mock('@/lib/server/office-auth',()=>({getOfficeDb}));
vi.mock('../office-ui',()=>({Card:({title,children})=><section><h2>{title}</h2>{children}</section>,Empty:({children})=><p>{children}</p>,buttonClass:'button',inputClass:'input'}));
vi.mock('../actions',()=>({createVoiceEntry:()=>{},updateVoiceEntry:()=>{},deleteVoiceEntry:()=>{},createSocialAccount:()=>{},updateSocialAccount:()=>{},updateSocialConfig:()=>{}}));
import Voice from './voice/page';import Accounts from './social-accounts/page';
const params={searchParams:Promise.resolve({})};
function setup(tables){getOfficeDb.mockResolvedValue({db:createSupabaseAdminMock({tables})});}
beforeEach(()=>setup({social_voice_entries:{data:[],error:null},social_accounts:{data:[],error:null},system_config:{data:{},error:null}}));
it('new wording defaults to review only',async()=>{const html=renderToStaticMarkup(await Voice(params));expect(html).toContain('value="off" selected=""');expect(html).toContain('Approve for draft generation');});
it('offers a schema-compatible company draft destination',async()=>{const html=renderToStaticMarkup(await Accounts(params));expect(html).toContain('value="company_page"');expect(html).not.toContain('value="organization"');expect(html).toContain('value="personal_profile"');expect(html).not.toContain('<option value="reddit"');expect(html).toContain('social_master_enabled_present');});
it.each(['voice','accounts','config'])('shows a %s load error instead of empty/off setup controls',async(mode)=>{setup({social_voice_entries:{data:null,error:mode==='voice'?{message:'private detail'}:null},social_accounts:{data:[],error:mode==='accounts'?{message:'private detail'}:null},system_config:{data:{},error:mode==='config'?{message:'private detail'}:null}});const html=renderToStaticMarkup(await (mode==='voice'?Voice:Accounts)(params));expect(html).toContain('role="alert"');expect(html).not.toContain('private detail');expect(html).not.toContain('<form');});

it('editing previously approved wording requires choosing approval again',async()=>{setup({social_voice_entries:{data:[{id:'qa',kind:'fact',body:'EDDY QA approved wording',enabled:true,approved_at:'2026-11-29',approved_by:'owner@example.invalid'}],error:null}});const html=renderToStaticMarkup(await Voice(params));const selects=[...html.matchAll(/<select name="enabled"[\s\S]*?<\/select>/g)].map(x=>x[0]);expect(selects).toHaveLength(2);for(const select of selects)expect(select).toContain('value="off" selected=""');expect(html).toContain('approve this revision');});

it('offers a read-only GET preview and editable central tags without publishing controls',async()=>{const html=renderToStaticMarkup(await Voice(params));expect(html).toContain('method="get"');expect(html).toContain('name="tags"');expect(html).toContain('Previews are not saved');expect(html).not.toContain('Publish now');});
it('excludes review-only and incompletely approved rows from preview',async()=>{setup({social_voice_entries:{data:[{id:'bad',kind:'opener',body:'UNAPPROVED SECRET COPY',enabled:true,approved_at:null,tags:[]}],error:null}});const html=renderToStaticMarkup(await Voice({searchParams:Promise.resolve({preview:'1'})}));expect(html).toContain('approved_brand_guidelines_missing');expect(html).not.toContain('Draft — human approval required');});
