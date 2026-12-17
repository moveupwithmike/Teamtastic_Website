import { vi } from "vitest";
import { createConversationContextService } from "@/lib/server/conversation-context/service";
import { createDraftPolicy, readAssertionHash } from "@/lib/server/draft-policy/policy";
import { fixture, message, PERSON, OTHER } from "./conversation-context-fixtures";
import brandBase from "../../docs/tracking/evidence/2026-11-29-approved-brand/approved-configuration.json";
import firstContact from "../../docs/tracking/evidence/2026-12-13-first-contact-v2/proposed-settings.json";
export { PERSON, OTHER };
export const POLICY_NOW="2026-12-15T12:00:00.000Z";
const groups=["items","revisions","events","heads","approvals","bindings","provider_states","provider_audit","provider_effects","provider_conflicts","delivery_evidence","provider_sources","principal_state","source_review"];
const put=(s,k,rows)=>{s.evidence[k]={rows,totalRows:rows.length};};
/** @type {Record<import("@/lib/server/draft-policy/contracts").DraftPurpose,import("@/lib/server/conversation-context/types").Purpose>} */
const map={first_contact:"first_contact",revise_unsent:"relationship_review",follow_up:"no_reply_followup",inbound_response:"recipient_response"};
export function fixtureBrand(extraPolicies=true){
 const entries=[...brandBase.entries,...firstContact.entries].map(e=>({id:e.id,kind:e.kind,label:e.label,body:e.body,tags:e.tags,enabled:true,approved_by:"Fictional local owner approval only",approved_at:"2026-12-13T12:00:00Z"}));
 if(extraPolicies)for(const [prefix,version] of [["follow-up","fictional-follow-up-policy"],["reply","fictional-reply-policy"]])for(const [suffix,body,kind,extra] of /** @type {[string,string,string,string[]][]} */ ([["guideline","Fictional isolated policy approval for contract tests, not approved production copy.","rule",["min-words:20","max-words:150","subject-count:1"]],["signature","Michael Glass\nFounder, Teamtastic\nhttps://www.teamtastic.events\n\nPlay. Connect. Celebrate!","signature",[]],["subject","Fictional proposed subject","phrase",[]],["template","Fictional isolated wording. No generated email.","phrase",[]]]))entries.push({id:"fictional-"+prefix+"-"+suffix,kind,label:"Fixture only",body,tags:["brand:teamtastic","channel:email","version:"+version,"role:"+prefix+"-"+suffix,...extra],enabled:true,approved_by:"Fictional local owner only",approved_at:"2026-12-13T12:00:00Z"});
 return {accountId:"fictional-account",id:"central-brand-fixture-only",asOf:POLICY_NOW,entries};
}
/** Builds a real accepted service result from fictional snapshot data; no DB/model/provider. */
/** @param {import("@/lib/server/draft-policy/contracts").DraftPurpose} purpose */
export async function policyFixture(purpose="first_contact", options={}){
 const tables={};
 if(options.delivered||purpose==="follow_up")tables.messages=[message("sent")];
 if(options.reply||purpose==="inbound_response")tables.messages=[...(tables.messages||[]),message("reply",{direction:"inbound",provider:"gmail",provider_message_id:"gmail-reply",from_address:"jordan@example.invalid",to_addresses:["owner@example.invalid"],status:"received",sent_at:null,received_at:"2026-12-02T11:00:00Z",body_text:options.inboundText||"Can you suggest two ideas for 25 people? January 2027 would suit. Budget is unknown.",classification:"question",classification_method:"recorded_fixture"})];
 if(purpose==="revise_unsent")tables[(options.revisionCategory&&["inbound_reply","inquiry_response"].includes(options.revisionCategory))?"sales_response_drafts":"outreach_drafts"]=[{id:"draft",prospect_id:PERSON,subject:"Original — exact",body_text:"Original promise — keep this wording.",status:"review",created_at:POLICY_NOW}];
 const f=fixture(tables);
 /** @type {import("@/lib/server/conversation-context/snapshot").EvidenceSnapshot} */
 const snapshot={version:"phase2d-snapshot-v1",prospectId:PERSON,principalId:"fictional-owner",authorizedSourceKinds:["outreach","response","inbound"],consistency:{mode:"postgres_statement_snapshot",token:"fictional-statement-snapshot",readOnly:true},sources:Object.fromEntries(Object.entries(f.tables).map(([k,rows])=>[k,{rows:structuredClone(rows),totalRows:rows.length}])),evidence:Object.fromEntries(groups.map(k=>[k,{rows:[],totalRows:0}])),limitations:["Fictional local fixture; no live correspondence"]};
 if(options.delivered||purpose==="follow_up"){
  put(snapshot,"bindings",[{id:"binding",prospect_id:PERSON,source_key:"fictional-source",message_id:"sent",recipient:"jordan@example.invalid",provider_message_id:"receipt-sent"}]);
  put(snapshot,"provider_sources",[{source_key:"fictional-source",provider:"resend",mode:"fictional_simulation",account_identity:"Fictional owned mailbox"}]);
  put(snapshot,"provider_states",[{event_id:"delivered",prospect_id:PERSON,binding_id:"binding",source_key:"fictional-source",recipient:"jordan@example.invalid",event_kind:"email.delivered",receipt_provenance:"authenticated_fixture_ingestion",state:"applied",hold_kind:"none",conflicted:false,required_effects:["status_delivered"]}]);
  put(snapshot,"provider_effects",[{event_id:"delivered",effect:"status_delivered"}]);
  snapshot.sources.resend_webhook_events={rows:[{id:"delivered",provider_message_id:"receipt-sent",event_type:"email.delivered",processed_at:POLICY_NOW,raw_payload:{}}],totalRows:1};
 }
 if(purpose==="revise_unsent"){
  put(snapshot,"items",[{id:"item",prospect_id:PERSON,source_kind:options.revisionCategory&&["inbound_reply","inquiry_response"].includes(options.revisionCategory)?"response":"outreach",source_id:"draft"}]);
  put(snapshot,"revisions",[{id:"r1",item_id:"item",prospect_id:PERSON,category:options.revisionCategory||"first_contact",provenance:"human_edited",payload:{from:{name:"Fictional Michael",address:"owner@example.invalid"},replyTo:{name:"Fictional owner",address:"owner@example.invalid"},to:[{name:"Jordan Example",address:"jordan@example.invalid"}],cc:[],bcc:[],text:"Original promise — keep this wording."},source_hash:"canonical-hash",hash_scheme:"eddy-email-pg17-jsonb-v1"}]);
  put(snapshot,"heads",[{item_id:"item",prospect_id:PERSON,revision_id:"r1",approval_id:"approval",state:"approved"}]);
  put(snapshot,"approvals",[{id:"approval",prospect_id:PERSON,item_id:"item",revision_id:"r1",payload_hash:"canonical-hash",canonical_version:"eddy-email-pg17-jsonb-v1",approved_by:"fictional-owner"}]);
  put(snapshot,"principal_state",[{id:"fictional-owner",kind:"business_owner",enabled:true,reviewSourceKinds:["outreach","response"]}]);
 }
 const context=await createConversationContextService({...f,snapshotReader:{read:async()=>structuredClone(snapshot)},now:()=>new Date(POLICY_NOW)})({prospectId:PERSON,purpose:map[purpose]});
 const scope={prospectId:PERSON,accountId:"fictional-account",principalId:"fictional-owner"};
 /** @type {import("@/lib/server/draft-policy/contracts").ReadAttestation} */
 const attestation={id:"fictional-read-attestation",hash:"0".repeat(64),observedAt:POLICY_NOW,evidenceClass:"trusted_reader_attestation",scope};
 /** @type {import("@/lib/server/draft-policy/contracts").DraftEvidence} */
 const evidence={scope,context,mailbox:{status:"current",checkedAt:POLICY_NOW,coversThrough:POLICY_NOW,validUntil:"2026-12-15T13:00:00Z",source:attestation},facts:[],marketing:[],replyReview:purpose==="inbound_response"||options.reply?{source:context.communications.find(x=>x.direction==="inbound").source,disposition:options.replyDisposition||"question",reviewerKind:"business_owner",reviewerId:"fictional-owner",provenance:attestation}:null};
 /** @type {import("@/lib/server/draft-policy/contracts").DraftGrant} */
 const grant={...scope,principalKind:"business_owner",capability:"prepare_local_draft_brief",localOnly:true,mailboxAddress:"owner@example.invalid",providerSourceKeys:["fictional-source"]};
 const target=purpose!=="first_contact"?structuredClone(context.communications.find(x=>purpose==="follow_up"?x.source.id==="sent":purpose==="inbound_response"?x.source.id==="reply":x.source.id==="draft").source):null;
 const request=/** @type {import("@/lib/server/draft-policy/contracts").DraftRequest} */({prospectId:PERSON,purpose,...(target?{target}:{}),...(purpose==="revise_unsent"?{revisionId:"r1"}:{})});
 bindReadAssertions(evidence);
 const brand=fixtureBrand(options.approvedPolicies!==false);
 const deps={authorize:vi.fn(async()=>structuredClone(grant)),readEvidence:vi.fn(async()=>structuredClone(evidence)),readBrand:vi.fn(async()=>structuredClone(brand)),now:()=>new Date(POLICY_NOW)};
 return {snapshot,evidence,grant,brand,deps,request,run:(/** @type {unknown} */ r=request)=>createDraftPolicy(deps)(r)};
}

/** Fixture-only trusted human/read assertions. No real mailbox/source is being verified. */
export function bindReadAssertions(evidence){
 const m=evidence.mailbox;m.source.hash=readAssertionHash(evidence.scope,{status:m.status,checkedAt:m.checkedAt,coversThrough:m.coversThrough,validUntil:m.validUntil});
 const review=evidence.replyReview;if(review){review.provenance=structuredClone(review.provenance);review.provenance.hash=readAssertionHash(evidence.scope,{sourceKey:review.source.table+":"+review.source.id,sourceHash:review.source.hash,disposition:review.disposition,reviewerKind:review.reviewerKind,reviewerId:review.reviewerId});}
}
export function reviewFact(evidence,fact){const reviewerKind="business_owner",reviewerId="fictional-owner";fact.review={reviewerKind,reviewerId,provenance:{id:"fictional-fact-review-"+fact.id,scope:structuredClone(evidence.scope),observedAt:POLICY_NOW,evidenceClass:"trusted_reader_attestation",hash:readAssertionHash(evidence.scope,{sourceKey:fact.source.table+":"+fact.source.id,sourceHash:fact.source.hash,field:fact.key,value:fact.value,excerpt:fact.excerpt,reviewerKind,reviewerId})}};return fact;}
