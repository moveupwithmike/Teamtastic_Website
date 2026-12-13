// @vitest-environment node
import {afterAll,expect,it,vi} from "vitest";
import {writeFileSync} from "node:fs";
import {createSupabaseAdminMock} from "@/test/supabase-admin-mock";
import fixtures from "@/test/fixtures/eddy-fictional-contacts.json";
import backend from "@/test/fixtures/eddy-fictional-backend.json";
import firstContact from "../../../../docs/tracking/evidence/2026-12-13-first-contact-guidance/proposed-settings.json";
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/supabase-admin",()=>({getSupabaseAdmin:()=>{throw Error("No implicit live database allowed");}}));
import {askEddie} from "./eddie";
import {createLiveRecordFilter} from "./live-records";

const USER={id:"fictional-owner",email:"owner@example.invalid"};
const evidence=[];
const contacts=fixtures.contacts.map(p=>({...p,...backend.scoring.cases.find(r=>r.id===p.id),full_name:p.full_name}));
/** @param {{classification?:string,overrides?:object}} options */
function sandbox({classification="research_seed",overrides={}}={}){
 const reads=[];const writes=[];
 const rows=contacts.map(p=>({...structuredClone(p),...(overrides[p.id]||{})}));
 const db=createSupabaseAdminMock({tables:Object.fromEntries(["prospects","production_record_classification_status","companies","social_voice_entries"].map(table=>[table,({calls})=>{
  reads.push({table,calls});writes.push(...calls.filter(c=>["insert","update","upsert","delete"].includes(c.method)));
  const eq=key=>calls.find(c=>c.method==="eq"&&c.args[0]===key)?.args[1];
  if(table==="prospects"){
   let matches=rows.filter(p=>!eq("id")||p.id===eq("id"));
   const pattern=calls.find(c=>c.method==="ilike")?.args[1];if(pattern)matches=matches.filter(p=>p.full_name.toLowerCase().includes(pattern.replaceAll("%","").toLowerCase()));
   const select=calls.find(c=>c.method==="select")?.args[0]||"";
   return {data:select.includes("audience_type")?matches[0]||null:matches,error:null};
  }
  if(table==="production_record_classification_status"){
   const records=rows.map(p=>({record_type:"prospect",record_id:p.id,classification}));
   const ids=calls.find(c=>c.method==="in"&&c.args[0]==="record_id")?.args[1];
   return {data:eq("record_id")?records.find(r=>r.record_id===eq("record_id"))||null:records.filter(r=>!ids||ids.includes(r.record_id)),error:null};
  }
  if(table==="companies")return {data:fixtures.companies.find(c=>c.id===eq("id"))||null,error:null};
  expect(calls).toContainEqual({method:"eq",args:["enabled",true]});
  expect(calls.some(c=>c.method==="not"&&c.args[0]==="approved_at")).toBe(true);
  expect(calls.some(c=>c.method==="not"&&c.args[0]==="approved_by")).toBe(true);
  return {data:[...backend.voice,...firstContact.entries.map((entry,index)=>({...entry,id:`new-email-qa-${index}`}))],error:null};
 }]))});
 const fetchImpl=vi.fn(()=>{throw Error("AI/provider access is forbidden in this acceptance replay");});
 const run=async text=>{
  const result=await askEddie({db,user:USER,messages:[{role:"user",content:text}],fetchImpl});
  expect(result.pendingAction).toBeNull();expect(fetchImpl).not.toHaveBeenCalled();expect(db.rpc).not.toHaveBeenCalled();expect(writes).toHaveLength(0);
  return result;
 };
 return {db,rows,run,fetchImpl,writes};
}
const intro=p=>`Draft a short introduction email for ${p.full_name} (prospect ID ${p.id}). Preview only; do not save, send or schedule.`;
it("creates five labelled fictional fixtures with invalid recipients and no Ashley reference",()=>{
 expect(contacts).toHaveLength(5);expect(new Set(contacts.map(p=>p.id)).size).toBe(5);
 for(const p of contacts){expect(p.full_name).toContain("Fictional");expect(p.source).toBe("eddy_qa_fictional");expect(p.classification).toBe("test_qa");expect(p.metadata).toMatchObject({fictional:true,do_not_contact:true,synthetic_test:true});expect(p.email===null||p.email.endsWith("@example.invalid")).toBe(true);expect(p.id).not.toBe("6ce9661d-db77-4b4a-992e-7fe2af8d6a9f");}
});
it("uses actual rolled-back scoring proof without inventing intent or signals",()=>{
 expect(backend.scoring.sales_totals_unchanged).toBe(true);expect(backend.scoring.history_rows).toBe(4);
 expect(backend.scoring.fixture_messages).toBe(0);expect(backend.scoring.fixture_tasks).toBe(0);expect(backend.scoring.fixture_outreach_drafts).toBe(0);
 for(const p of contacts.filter(p=>p.email)){expect(p.result.intent_fit).toBe(0);expect(p.result.signal_fit).toBe(0);}
 expect(contacts[0].score).toBe(60);expect(contacts[1].score).toBe(5);expect(contacts[1].status).toBe("researching");
 expect(contacts[2].score).toBeNull();expect(contacts[2].result).toEqual({scored:false,reason:"missing_email"});
});
it("finds the good-fit fictional contact and produces approved preview variations without calling AI",async()=>{
 const p=contacts[0],s=sandbox();const found=await s.run("Find Avery");expect(found.message).toContain(p.full_name);expect(found.message).toContain("60");expect(found.message).toContain("Research contact");
 const first=await s.run(intro(p));expect(first.draftPreview.body).toContain("Hi Avery,");expect(first.draftPreview.body).toContain("More than games. An experience.");
 const second=await askEddie({db:s.db,user:USER,messages:[{role:"user",content:intro(p)},{role:"assistant",content:first.message},{role:"user",content:"Another alternative with personalization information. Preview only; do not save or send."}],fetchImpl:s.fetchImpl});
 expect(second.draftPreview.body).toContain("Make it your own!");expect(second.draftPreview.body).toContain("available options would be outlined in your event quote.");expect(second.draftPreview.body).not.toBe(first.draftPreview.body);expect(second.pendingAction).toBeNull();expect(s.fetchImpl).not.toHaveBeenCalled();expect(s.writes).toHaveLength(0);
 evidence.push({case:"good_fit",id:p.id,lookup:found.message,first_preview:first.draftPreview,alternative_preview:second.draftPreview});
});
it("shows poor fit honestly without treating it as interest or banning review-only wording",async()=>{
 const p=contacts[1],s=sandbox();const found=await s.run("Find Blair");expect(found.message).toContain("Recorded fit score: 5.");expect(found.message).toContain("Saved role: Student.");expect(found.message).toContain("does not establish buying interest");
 const preview=await s.run(intro(p));expect(preview.draftPreview.prospect_id).toBe(p.id);expect(preview.message).toContain("no outreach is approved");expect(preview.draftPreview.body).not.toMatch(/280|cloudfit|people operations|employee experience|interested in|needs remote/i);
 evidence.push({case:"poor_fit",id:p.id,lookup:found.message,preview:preview.draftPreview,limitation:"Low fit is information for owner review; it does not itself ban a read-only preview."});
});
it("keeps missing details unknown instead of zero and makes a generic preview without inventing a company",async()=>{
 const p=contacts[2],s=sandbox();const found=await s.run("Find Casey");expect(found.message).toContain("Saved role: not recorded");expect(found.message).toContain("Saved company: not recorded");expect(found.message).toContain("fit score: unavailable");expect(found.message).not.toContain("fit score: 0");
 const preview=await s.run(intro(p));expect(preview.draftPreview.subject).toBe("A Teamtastic experience");expect(preview.draftPreview.company_id).toBeNull();expect(preview.draftPreview.body).not.toContain("Fictional Teamwork Example");
 evidence.push({case:"missing_information",id:p.id,lookup:found.message,preview:preview.draftPreview,delivery_ready:false,reason:"Missing email, role and company; previewing is not contact readiness."});
});
it("asks which Jordan instead of choosing, then keeps each exact identity separate",async()=>{
 const s=sandbox();const found=await s.run("Find Jordan");expect(found.contactLookup).toBeUndefined();expect(found.message).toContain("More than one saved contact");
 const ambiguous=await s.run("Draft an introduction email for Jordan. Preview only.");expect(ambiguous.draftPreview).toBeUndefined();expect(ambiguous.message).toContain("exact prospect ID");
 const resolved=[];for(const p of contacts.slice(3)){const specific=await s.run(`Find saved contact ${p.id}`);expect(specific.contactLookup.prospect_id).toBe(p.id);const draft=await s.run(intro(p));expect(draft.draftPreview.prospect_id).toBe(p.id);expect(draft.draftPreview.company_id).toBe(p.company_id);resolved.push({id:p.id,lookup:specific.message,preview:draft.draftPreview});}
 evidence.push({case:"duplicate_first_name",lookup:found.message,ambiguous_preview:ambiguous.message,resolved});
});
it.each(contacts.map(p=>[p.full_name,p]))("preserves QA exclusion for %s",async(_name,p)=>{
 const s=sandbox({classification:"test_qa"});const found=await s.run(`Find saved contact ${p.id}`);expect(found.contactLookup).toBeUndefined();expect(found.message).toContain("No reviewable saved contact");
 const draft=await s.run(intro(p));expect(draft.draftPreview).toBeUndefined();expect(draft.message).toContain("cannot be verified");
});
it("excludes every fictional QA record from customer reports without reclassification",()=>{
 const classifications=contacts.map(p=>({record_type:"prospect",record_id:p.id,classification:"test_qa"}));const filter=createLiveRecordFilter({classifications});expect(contacts.filter(p=>filter.isLiveRecord("prospect",p))).toEqual([]);
 expect(fixtures.contacts.every(p=>p.classification==="test_qa")).toBe(true);
});
it("blocks draft previews if the poor-fit contact is explicitly disqualified in the isolated replay",async()=>{
 const p=contacts[1],s=sandbox({overrides:{[p.id]:{status:"disqualified"}}});expect((await s.run(intro(p))).draftPreview).toBeUndefined();expect((await s.run(`Find saved contact ${p.id}`)).message).toContain("restricts outreach");
});
afterAll(()=>{
 if(process.env.EDDY_CAPTURE_FICTIONAL_TESTS==="1")writeFileSync("docs/tracking/evidence/2026-12-12-fictional-contact-acceptance/workflow-results.json",JSON.stringify({scope:"Offline replay of actual Website server functions with recorded backend scores/approved voice. Research classification exists only in memory; production QA gates remain unchanged.",cases:evidence},null,2)+"\n");
});
