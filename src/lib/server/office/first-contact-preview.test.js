// @vitest-environment node
import { afterAll, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import settings from "../../../../docs/tracking/evidence/2026-12-13-first-contact-guidance/proposed-settings.json";
import library from "@/test/fixtures/eddy-email-brand.json";
import { groupVoiceEntries } from "./social-voice";
import { buildFirstContactPreview } from "./first-contact-preview";
vi.mock("server-only", () => ({}));
function voice() {
 return groupVoiceEntries([...library.live_entries,...settings.entries.map((entry,i)=>({...entry,id:`qa-${i}`}))]);
}
it("keeps proposed live configuration explicitly unapproved and disabled",()=>{
 expect(settings.status).toBe("proposed_not_applied");
 expect(settings.entries.every(entry=>!entry.enabled&&!entry.approved_at&&!entry.approved_by)).toBe(true);
});
it("offers three conversational openings with founder, one CTA, website and signature",()=>{
 const openings=[];
 for(let variation=0;variation<3;variation++){
  const draft=buildFirstContactPreview({voice:voice(),companyName:"Valor Software",variation});
  expect(draft.ok).toBe(true);expect(draft.word_count).toBeGreaterThanOrEqual(90);expect(draft.word_count).toBeLessThanOrEqual(150);
  expect(draft.caption).toContain("Michael, founder of Teamtastic");expect(draft.caption).toContain("Valor Software");
  expect(draft.caption).toContain("professionally hosted");expect(draft.caption).toContain("friendly competition");
  expect(draft.caption).toContain("employee engagement");expect(draft.caption).toContain("https://www.teamtastic.events");
  expect(draft.caption).toContain("Founder, Teamtastic");expect(draft.caption).toContain("Play. Connect. Celebrate!");
  expect(draft.caption).not.toMatch(/guarantee|discount|Michael as (?:your |the )?host|limited time/i);
  // An opening question and a single final reply invitation, no extra CTA.
  expect(draft.caption.match(/\?/g)).toHaveLength(2);
  openings.push(draft.caption.split("\n")[0]);
 }
 expect(new Set(openings).size).toBe(3);
});
it.each(["first-contact-guideline","first-contact-template","first-contact-signature","brand-policy"])("holds instead of reverting to slogans when %s is missing",role=>{
 const v=voice();for(const key of Object.keys(v))v[key]=v[key].filter(entry=>!entry.tags.includes(`role:${role}`));
 expect(buildFirstContactPreview({voice:v,companyName:"Anju Software"}).ok).toBe(false);
});
it("rejects out-of-range bodies, unknown placeholders, missing website and invalid length config",()=>{
 for(const body of ["Too short.","word ".repeat(151),settings.entries[1].body+" {{unverified_claim}}"]){
  const v=voice();v.phrases.find(entry=>entry.tags.includes("role:first-contact-template")).body=body;
  expect(buildFirstContactPreview({voice:v,companyName:"Anju Software"}).ok).toBe(false);
 }
 const v=voice();v.signatures.find(entry=>entry.tags.includes("role:first-contact-signature")).body="Michael";
 expect(buildFirstContactPreview({voice:v,companyName:null}).ok).toBe(false);
 const invalid=voice();invalid.rules.find(entry=>entry.tags.includes("role:first-contact-guideline")).tags.push("max-words:invalid");
 invalid.rules.find(entry=>entry.tags.includes("role:first-contact-guideline")).tags=invalid.rules.find(entry=>entry.tags.includes("role:first-contact-guideline")).tags.filter(tag=>tag!=="max-words:150");
 expect(buildFirstContactPreview({voice:invalid,companyName:null}).ok).toBe(false);
});
it("uses a generic team reference when company is unknown, never an invented company",()=>{
 const result=buildFirstContactPreview({voice:voice(),companyName:null});
 expect(result.ok).toBe(true);expect(result.caption).toContain("your team");expect(result.caption).not.toContain("{{");
});

it("varies the initial opening by saved contact without a counter write",()=>{
 const alina=buildFirstContactPreview({voice:voice(),companyName:"Valor Software",identityVariant:Number.parseInt("d9dca75e",16)});
 const ngoc=buildFirstContactPreview({voice:voice(),companyName:"Anju Software",identityVariant:Number.parseInt("f2da5780",16)});
 expect(alina.ok&&ngoc.ok).toBe(true);expect(alina.caption.split("\n")[0]).not.toBe(ngoc.caption.split("\n")[0]);
});

afterAll(()=>{
 if(process.env.EDDY_CAPTURE_FIRST_CONTACT!=="1")return;
 const previews=[{name:"Alina Pakhucha",company:"Valor Software",key:"d9dca75e"},{name:"Ngoc Tang",company:"Anju Software",key:"f2da5780"}].map(contact=>{
  const draft=buildFirstContactPreview({voice:voice(),companyName:contact.company,identityVariant:Number.parseInt(contact.key,16)});
  return {name:contact.name,subject:`Teamtastic for ${contact.company}`,body:`Hi ${contact.name.split(" ")[0]},\n\n${draft.caption}`,word_count_excluding_signature:draft.word_count};
 });
 writeFileSync("docs/tracking/evidence/2026-12-13-first-contact-guidance/sample-previews.json",JSON.stringify({scope:"Offline previews; proposed settings are not applied, no real records read or changed",previews},null,2)+"\n");
});
