import { SOURCES } from "@/lib/server/conversation-context/sources";
export const PERSON="11111111-1111-4111-8111-111111111111",OTHER="22222222-2222-4222-8222-222222222222",COMPANY="33333333-3333-4333-8333-333333333333",CAMPAIGN="44444444-4444-4444-8444-444444444444",OLD="55555555-5555-4555-8555-555555555555",SEQ="66666666-6666-4666-8666-666666666666";
export const NOW="2026-12-13T12:00:00.000Z";
export function message(id="msg-1", edit={}) {return {id,prospect_id:PERSON,direction:"outbound",channel:"email",message_type:"prospecting",subject:"A fictional team experience",body_text:"Hi Jordan,\n\nI am Michael, founder of Teamtastic. Imagine colleagues sharing laughter and friendly competition in a professionally hosted game show. Would you like two ideas?",body_html:null,from_address:"owner@example.invalid",to_addresses:["jordan@example.invalid"],provider:"resend",provider_message_id:"receipt-"+id,status:"sent",sent_at:"2026-12-01T10:00:00Z",created_at:"2026-12-01T10:00:01Z",...edit};}
export function fixture(edit={}) {
 /** @type {Record<string, any[]>} */
 const tables={...Object.fromEntries(Object.keys(SOURCES).map(t=>[t,[]])),prospects:[{id:PERSON,full_name:"Jordan Example",email:"jordan@example.invalid",company_id:COMPANY,job_title:"People Operations Manager",status:"qualified",metadata:{email_status:"verified"},created_at:NOW,updated_at:NOW}],companies:[{id:COMPANY,name:"Fictional Example Co"}],...edit};
 const calls=[];const failures=new Set();let force;
 /** @type {import("@/lib/server/conversation-context/types").ReadPort} */
 const reader={async read(spec){calls.push(structuredClone(spec));if(failures.has(spec.table))return {rows:[],failed:true};if(force){const result=await force(spec,tables);return {...result,totalRows:result.totalRows??result.rows.length};}
  let rows=tables[spec.table]||[];for(const [k,v] of Object.entries(spec.equals||{}))rows=rows.filter(r=>r[k]===v);if(spec.in)rows=rows.filter(r=>spec.in.values.includes(String(r[spec.in.column])));
  const totalRows=rows.length;
  rows=[...rows].sort((a,b)=>String(a.id)<String(b.id)?-1:1).slice(spec.offset,spec.offset+spec.limit);
  return {rows:structuredClone(rows),totalRows};
 }};
 /** @type {import("@/lib/server/conversation-context/types").Dependencies["authorize"]} */
 const authorize=async request=>({actorId:"fictional-owner",agent:"website_eddy",scope:"website_office",prospectId:request.prospectId});
 return {tables,calls,reader,failures,setForce(fn){force=fn;},authorize,now:()=>new Date(NOW)};
}
export function scenarios(){
 const enrollment={id:"enrollment-1",prospect_id:PERSON,sequence_id:SEQ,status:"active",current_step:1,next_action_at:"2026-12-07T10:00:00Z",created_at:NOW};
 const sequence={id:SEQ,status:"active",requires_approval:true};
 return {
 A:fixture(),
 B:fixture({messages:[message("b",{sequence_enrollment_id:"enrollment-1"})],sequence_enrollments:[enrollment],sequences:[sequence]}),
 C:fixture({messages:[message("c"),message("reply-c",{direction:"inbound",provider:"gmail",status:"received",provider_message_id:"gmail-c",from_address:"jordan@example.invalid",to_addresses:["owner@example.invalid"],sent_at:null,received_at:"2026-12-02T11:00:00Z",body_text:"Could you share two ideas? We have not chosen a date.",classification:"question",header_message_id:"<fictional-reply@example.invalid>",in_reply_to:"<fictional-first@example.invalid>"})],sequence_enrollments:[{...enrollment,status:"stopped_reply",next_action_at:null}],sequences:[sequence]}),
 D:fixture({messages:[message("old",{sequence_enrollment_id:"old-enrollment"}),message("new",{sequence_enrollment_id:"new-enrollment",sent_at:"2026-12-09T10:00:00Z"})],outreach_drafts:[{id:"draft-old",prospect_id:PERSON,campaign_id:OLD,sequence_enrollment_id:"old-enrollment",subject:"Old campaign",body_text:"Old fictional draft",status:"rejected",created_at:NOW},{id:"draft-new",prospect_id:PERSON,campaign_id:CAMPAIGN,sequence_enrollment_id:"new-enrollment",subject:"Current campaign",body_text:"Current fictional draft",status:"review",created_at:NOW}],eddie_campaigns:[{id:OLD,name:"Previous fictional campaign",research_status:"paused"},{id:CAMPAIGN,name:"Current fictional campaign",research_status:"paused"}],sequence_enrollments:[{...enrollment,id:"old-enrollment",status:"completed"},{...enrollment,id:"new-enrollment",status:"paused",current_step:0}],sequences:[sequence]}),
 E:fixture({messages:[message("missing",{body_text:null,body_html:null})]})};
}
