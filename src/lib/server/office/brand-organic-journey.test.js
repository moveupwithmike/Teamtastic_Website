// @vitest-environment node
import {it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {createSupabaseAdminMock} from '@/test/supabase-admin-mock';
vi.mock('server-only',()=>({}));
import {buildMorningProposals} from './social-generator';
import {createHelpfulDraft,organicFingerprint,recommendLandingPage,scoreOrganicIntent} from '../organic-intent';
it('creates only review drafts from QA voice and preserves a complete platform caption',async()=>{
 const voice=[['opener','[EDDY QA] Make a moment for the team.'],['fact','[EDDY QA] This is sample wording for a draft test.'],['phrase','[EDDY QA] Plan a shared activity.'],['avoid','synergy']].map(([kind,body])=>({id:randomUUID(),kind,body,label:'EDDY QA fixture',source:'qa_fixture',enabled:true,approved_by:'qa-fixture',approved_at:'2001-03-01T12:00:00Z'}));
 const account={id:randomUUID(),platform:'linkedin',account_name:'EDDY QA draft account',destination:'https://example.invalid/no-publishing',requires_manual_post:true,status:'connected'};
 const runId=randomUUID(),events=[],drafts=[];let completion={status:"unconfirmed"};
 const db=createSupabaseAdminMock({tables:{system_config:{data:{social_generator_enabled:true},error:null},social_voice_entries:{data:voice,error:null},social_accounts:{data:[account],error:null},social_generation_runs:({calls})=>{const op=calls[0];if(op.method==='update')completion=op.args[0];return {data:{id:runId},error:null};},distribution_items:({calls})=>{if(calls[0]?.method==='insert'){drafts.push(...calls[0].args[0].map(row=>({...row,id:randomUUID()})));return {data:drafts.map(({id,title,channel,status})=>({id,title,channel,status})),error:null};}return {data:[],error:null};},distribution_item_events:({calls})=>{events.push(calls[0].args[0]);return {data:null,error:null};}}});
 const result=await buildMorningProposals({db,now:new Date('2001-03-01T12:00:00Z')});
 expect(result.enabled).toBe(true);expect(result.created).toBeGreaterThan(0);expect(completion?.status).toBe('completed');expect(events).toHaveLength(drafts.length);
 for(const draft of drafts){expect(draft.status).toBe('draft');expect(draft.requires_manual_post).toBe(true);expect(draft.caption).toContain(draft.hook);expect(draft.caption).toContain(draft.cta);expect(draft.voice_sources.length).toBeGreaterThan(0);expect(draft.decision.automatic_publishing).toBe(false);}
 const title='[EDDY QA] Planning a remote corporate holiday team building event for 100 employees next week';
 const excerpt='[EDDY QA] Looking for vendor ideas and budget guidance for a virtual holiday team event.';
 const token=randomUUID(),url='https://example.invalid/eddy-qa/'+token,page=recommendLandingPage(title+' '+excerpt);
 const organic={id:randomUUID(),title,excerpt,source_url:url,tracking_token:token,page,fingerprint:organicFingerprint(url,excerpt),scored:scoreOrganicIntent(title,excerpt),draft:createHelpfulDraft({excerpt,recommendedPage:page,trackingToken:token})};
 expect(organic.scored.score).toBeGreaterThanOrEqual(80);expect(organic.draft.trackedUrl).toContain(token);
 if(process.env.EDDY_BRAND_FIXTURE_OUT)writeFileSync(process.env.EDDY_BRAND_FIXTURE_OUT,JSON.stringify({voice,account,runId,completion,drafts,events,organic},null,2)+'\n');
});
