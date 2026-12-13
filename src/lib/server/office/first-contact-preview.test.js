// @vitest-environment node
import { expect, it, vi } from "vitest";
import settings from "../../../../docs/tracking/evidence/2026-12-13-first-contact-v2/proposed-settings.json";
import library from "@/test/fixtures/eddy-email-brand.json";
import { groupVoiceEntries } from "./social-voice";
import { buildFirstContactPreview } from "./first-contact-preview";
vi.mock("server-only", () => ({}));
const ID="599f825f-f762-452d-a858-1b10f2da5780";
const roles=role=>settings.entries.filter(entry=>entry.tags.includes(`role:${role}`));
function voice() {return groupVoiceEntries([...library.live_entries,...structuredClone(settings.entries)]);}
const compose=(options={})=>buildFirstContactPreview({voice:voice(),companyName:"Anju Software",jobTitle:"Head of People",prospectId:ID,...options});
it("keeps proposed settings disabled until publication approval",()=>{
 expect(settings.status).toBe("proposed_not_applied");expect(settings.entries.every(entry=>!entry.enabled&&!entry.approved_at&&!entry.approved_by)).toBe(true);
});
it.each([0,1,2,3])("uses approved subject %i, 100–150-word experience copy, CTA and exact signature",identityVariant=>{
 const draft=compose({identityVariant});expect(draft.ok).toBe(true);
 expect(draft.word_count).toBeGreaterThanOrEqual(100);expect(draft.word_count).toBeLessThanOrEqual(150);
 expect(draft.subject).toBe(roles("first-contact-subject")[identityVariant].body.replace("{{company_name}}","Anju Software"));
 expect(draft.caption).toContain("Michael, founder of Teamtastic");expect(draft.caption).toContain("Anju Software");
 expect(draft.caption).toContain("professionally hosted");expect(draft.caption).toMatch(/company trivia/i);
 expect(draft.caption).toContain("More than games. An experience.");
 expect(draft.caption).toContain("Michael Glass\nFounder, Teamtastic\nhttps://www.teamtastic.events\n\nPlay. Connect. Celebrate!");
 expect(draft.caption).not.toMatch(/quote|pricing|guarantee|discount|remote|hybrid|culture|Michael as (?:your |the )?host|limited time/i);
 expect(roles("first-contact-cta").some(entry=>draft.caption.includes(entry.body))).toBe(true);
 expect(draft.subject_assignment).toMatchObject({prospect_id:ID,subject:draft.subject,wording_version:"first-contact-v2",persisted:false,status:"preview_only",response_rate:null,delivery_count:0});
});
it.each(["first-contact-guideline","first-contact-template","first-contact-signature","first-contact-subject","first-contact-cta","brand-policy"])("holds when required %s is missing",role=>{
 const v=voice();for(const key of Object.keys(v))v[key]=v[key].filter(entry=>!entry.tags.includes(`role:${role}`));expect(compose({voice:v}).ok).toBe(false);
});
it("does not change subject assignment on an alternative or a database row reordering",()=>{
 const first=compose(),next=compose({variation:1});expect(first.subject).toBe(next.subject);expect(first.subject_assignment.assignment_key).toBe(next.subject_assignment.assignment_key);expect(first.caption).not.toBe(next.caption);
 const v=voice();v.phrases.reverse();expect(compose({voice:v}).subject_assignment).toEqual(first.subject_assignment);
});
it("accepts an explicitly requested approved subject and rejects proposed/unrecognized copy",()=>{
 const requestedSubject="Your team deserves a play break";expect(compose({requestedSubject}).subject).toBe(requestedSubject);
 expect(compose({requestedSubject:"Our guaranteed results for your remote team"}).ok).toBe(false);
 const v=voice();v.phrases.push({...roles("first-contact-subject")[0],id:"unreviewed",body:"New automatic subject"});expect(compose({voice:v}).ok).toBe(false);
});
it("requires V2 guidance instead of using stale 90-word settings or V1 blocks",()=>{
 const v=voice();v.rules.find(entry=>entry.tags.includes("role:first-contact-guideline")).tags=v.rules.find(entry=>entry.tags.includes("role:first-contact-guideline")).tags.map(tag=>tag==="min-words:100"?"min-words:90":tag);
 expect(compose({voice:v}).ok).toBe(false);
 for(const key of Object.keys(v))v[key]=v[key].map(entry=>({...entry,tags:entry.tags.filter(tag=>tag!=="version:first-contact-v2")}));expect(compose({voice:v}).ok).toBe(false);
});
it.each(["I hope this email finds you well.","I wanted to reach out.","I am reaching out to introduce our services.","Synergy","Leverage","Guaranteed results","Your quote confirms","Available options would be outlined in your event quote.","The kind of employee engagement we aim to create.","😀","🇺🇸","!!!","**Advertisement**","\n- Bullet point","{{invented_fact}}"])("rejects prohibited first-contact material: %s",body=>{
 const v=voice();v.phrases.find(entry=>entry.tags.includes("role:first-contact-template")).body+="\n\n"+body;expect(compose({voice:v}).ok).toBe(false);
});
it("rejects unapproved signature punctuation, missing website and out-of-range body length",()=>{
 for(const suffix of ["Play. connect. Celebrate!","Play. Connect. Celebrate."]){const v=voice();v.signatures.find(entry=>entry.tags.includes("role:first-contact-signature")).body="Michael Glass\nFounder, Teamtastic\nhttps://www.teamtastic.events\n\n"+suffix;expect(compose({voice:v}).ok).toBe(false);}
 for(const body of ["Too short.","word ".repeat(151)]){const v=voice();v.phrases.find(entry=>entry.tags.includes("role:first-contact-template")).body=body;expect(compose({voice:v}).ok).toBe(false);}
 const v=voice();v.signatures.find(entry=>entry.tags.includes("role:first-contact-signature")).body="Michael Glass";expect(compose({voice:v}).ok).toBe(false);
});
it("uses a generic team reference when company and role are unknown",()=>{
 const draft=compose({companyName:null,jobTitle:null,identityVariant:2});expect(draft.ok).toBe(true);expect(draft.caption).toContain("your team");expect(draft.caption).not.toMatch(/Head of People|{{|null|undefined/);
});
it("provides four distinct openings and CTA choices without changing the official tagline",()=>{
 const drafts=[0,1,2,3].map(identityVariant=>compose({identityVariant}));expect(new Set(drafts.map(d=>d.caption.split("\n")[0])).size).toBe(4);
 expect(new Set(drafts.map(d=>d.caption.split("\n\n").at(-3))).size).toBe(4);
});

it("requires the official positioning statement to retain its exact wording",()=>{
 const v=voice();v.phrases.find(entry=>entry.tags.includes("role:first-contact-template")).body=v.phrases.find(entry=>entry.tags.includes("role:first-contact-template")).body.replace("More than games. An experience.","More Than Games: An Experience");expect(compose({voice:v}).ok).toBe(false);
});
