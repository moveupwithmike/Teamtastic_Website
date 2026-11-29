// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
vi.mock('server-only', () => ({}));
import { groupVoiceEntries } from './social-voice';
import { buildBrandDraft } from './social-brand-drafts';

const approved = JSON.parse(readFileSync('docs/tracking/evidence/2026-11-29-approved-brand/approved-configuration.json', 'utf8'));
const voice = () => groupVoiceEntries(structuredClone(approved.entries));
const input = () => ({voice:voice(), channel:'linkedin', audience:'corporate', objective:'awareness'});

describe('centrally managed brand drafts', () => {
  it('generates read-only examples from the verified live brand records',()=>{
    const live=JSON.parse(readFileSync('docs/tracking/evidence/2026-11-29-approved-brand/live-configuration.json','utf8'));
    const entries=live.entries.filter(entry=>entry.enabled&&entry.approved_by&&entry.approved_at);
    expect(entries).toHaveLength(26);expect(live.destination).toMatchObject({manual:true,status:'disconnected',write_enabled:false,has_credentials:false,destination:null});
    const drafts=[{audience:'corporate',objective:'awareness'},{audience:'remote',objective:'awareness'},{audience:'corporate',objective:'consideration'}].map(selection=>buildBrandDraft({voice:groupVoiceEntries(entries),channel:'linkedin',...selection}));
    expect(drafts.every(draft=>draft.ok)).toBe(true);
    if(process.env.EDDY_BRAND_SAMPLES)writeFileSync(process.env.EDDY_BRAND_SAMPLES,JSON.stringify({source:'Verified live approved library; deterministic local preview, no provider calls or database writes',drafts},null,2)+'\n');
  });
  it('varies relevant hooks without adding invented claims or publication approval', () => {
    const drafts = [0,1,2].map(variation => buildBrandDraft({...input(), variation}));
    expect(new Set(drafts.map(draft => draft.hook)).size).toBe(3);
    for (const draft of drafts) {
      expect(draft).toMatchObject({ok:true,status:'draft',approved_at:null,scheduled_for:null,automatic_publishing:false,requires_manual_post:true});
      for (const paragraph of draft.caption.split('\n\n')) expect(approved.entries.some(entry => entry.body === paragraph)).toBe(true);
      expect(draft.caption).toContain('Play. Connect. Celebrate!');
      expect(draft.guidance.some(entry => entry.body.includes("Michael's availability"))).toBe(true);
    }
  });
  it('selects the remote-team hook and quote/customization by objective', () => {
    expect(buildBrandDraft({...input(), audience:'remote'}).hook).toBe('Different locations. One incredible shared experience.');
    expect(buildBrandDraft({...input(), objective:'conversion'}).caption).toContain('Your personalized event quote outlines');
    const draft=buildBrandDraft({...input(),objective:'consideration'});
    expect(draft.caption).toContain('Available customization options will be outlined in your event quote.');
    expect(draft.caption).not.toContain('Your personalized event quote outlines');
  });
  it('applies wording, hook eligibility and channel limits directly from changed data', () => {
    const data=input(); data.voice.openers=[{id:'new',body:'Owner revised hook.',tags:['audience:corporate','channel:linkedin','objective:awareness']}];
    expect(buildBrandDraft(data).hook).toBe('Owner revised hook.');
    expect(buildBrandDraft({...data,audience:'remote'})).toMatchObject({ok:false,reason:'approved_hook_missing'});
    data.voice.rules.find(entry=>entry.tags.includes('role:channel-guideline')).tags=['role:channel-guideline','channel:linkedin','max-length:10'];
    expect(buildBrandDraft(data)).toMatchObject({ok:false,reason:'channel_length_or_config'});
  });
  it.each(['cheap team building','JUST A GAME','mandatory—fun'])('blocks prohibited phrase: %s', body => {
    const data=input();data.voice.openers=[{id:'bad',body,tags:[]}];
    expect(buildBrandDraft(data)).toMatchObject({ok:false,reason:'prohibited_wording'});
  });
  it('blocks a newly prohibited phrase without deployment',()=>{
    const data=input();data.voice.avoid.push({id:'new',body:'experience',tags:[]});
    expect(buildBrandDraft(data)).toMatchObject({ok:false,reason:'prohibited_wording'});
  });
  it.each(['instagram','reddit','x','facebook'])('does not assume approval for an unconfigured channel: %s',channel=>{
    expect(buildBrandDraft({...input(),channel})).toMatchObject({ok:false,reason:'approved_brand_guidelines_missing'});
  });
  it('fails closed if the approved policy disappears',()=>{
    const data=input();data.voice.rules=data.voice.rules.filter(entry=>!entry.tags.includes('role:brand-policy'));
    expect(buildBrandDraft(data)).toMatchObject({ok:false});
  });
});
