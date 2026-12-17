// @vitest-environment node
import { expect, it } from "vitest";
import { createConversationContextService } from "./service";
import { SOURCES } from "./sources";
import { fixture, message, scenarios, PERSON, CAMPAIGN, OLD, NOW } from "@/test/conversation-context-fixtures";
/** @type {import("./types").ContextRequest} */
const request={prospectId:PERSON,purpose:"relationship_review"};
const read=f=>createConversationContextService(f)(request);
const edgeOutputs={};
it("preserves the exact original subject including whitespace punctuation and Unicode",async()=>{
 const subject="  Re: Your team's plans — 17 December? 💬  ";const out=await read(fixture({messages:[message("subject",{subject})]}));expect(out.communications[0].subject).toBe(subject);
});
it("preserves exact promises and commitments without substituting interpretations",async()=>{
 const text="I will send two options by 17 December 2026.\nWe agreed: no calls before January; the price is not confirmed.\nPlease retain these exact words.";
 const out=await read(fixture({messages:[message("commitment",{body_text:text})]}));expect(out.communications[0].body.text).toBe(text);expect(out.communications[0].source.id).toBe("commitment");edgeOutputs.commitment=out;
});
it("normalizes identical receipt retries without inflating correspondence or losing original source references",async()=>{
 const f=fixture({messages:[message("a",{provider_message_id:"same"}),message("b",{provider_message_id:"same",created_at:NOW})]});const before=structuredClone(f.tables);const out=await read(f);
 expect(out.status).toBe("complete");expect(out.communications).toHaveLength(1);expect(out.correspondenceCount).toBe(1);expect([out.communications[0].source,...out.communications[0].relatedSources].map(s=>s.id).sort()).toEqual(["a","b"]);expect(f.tables).toEqual(before);expect(await read(f)).toEqual(out);edgeOutputs.duplicate=out;
});
it("counts an accepted attempt and matching message as one correspondence while retaining lifecycle evidence",async()=>{
 const m=message("a");const f=fixture({messages:[m],outreach_drafts:[{id:"draft",prospect_id:PERSON,subject:m.subject,body_text:m.body_text,status:"sending",created_at:NOW}],marketing_email_attempts:[{id:"attempt",prospect_id:PERSON,kind:"prospecting",source_id:"draft",message:{to:m.to_addresses[0],from:m.from_address,subject:m.subject,text:m.body_text},status:"accepted",provider_message_id:m.provider_message_id,accepted_at:m.sent_at,created_at:NOW}]});
 const out=await read(f);expect(out.status).toBe("complete");expect(out.correspondenceCount).toBe(1);expect(out.communications.some(c=>c.kind==="attempt")).toBe(true);expect(out.communications.some(c=>c.kind==="message")).toBe(true);
});
it("retains contradictory snapshots under one receipt and flags the conflict",async()=>{
 const out=await read(fixture({messages:[message("a",{provider_message_id:"same"}),message("b",{provider_message_id:"same",body_text:"A different commitment"})]}));expect(out.status).toBe("conflicting");expect(out.communications).toHaveLength(2);expect(out.correspondenceCount).toBe(1);
});
it("retains future reconnect wording and advises a hold without creating a schedule",async()=>{
 const f=scenarios().C;const text="Please reconnect on 15 January 2027. Do not email me before that date.";f.tables.messages[1].body_text=text;f.tables.messages[1].classification="unknown";const before=structuredClone(f.tables);const out=await read(f);
 expect(out.communications.find(c=>c.direction==="inbound").body.text).toBe(text);expect(out.holdRecommended).toBe(true);expect(out.outreach.advisoryBlocks).toContain("inbound_received");expect(out.communications.every(c=>c.lifecycle.scheduledAt===null)).toBe(true);expect(f.tables).toEqual(before);edgeOutputs.reconnect=out;
});
it("keeps previous-campaign unsubscribe and suppression visible in a current-campaign review",async()=>{
 const f=scenarios().D;f.tables.messages.push(message("old-unsubscribe",{direction:"inbound",status:"received",sent_at:null,received_at:NOW,provider:"gmail",classification:"unsubscribe",body_text:"Stop all marketing, including future campaigns.",sequence_enrollment_id:"old-enrollment"}));f.tables.leads.push({id:"old-lead",prospect_id:PERSON,unsubscribed:true});f.tables.suppression_list.push({id:"old-stop",email_normalized:"jordan@example.invalid",reason:"unsubscribe"});
 const before=structuredClone(f.tables);const out=await createConversationContextService(f)({...request,campaignId:CAMPAIGN});expect(out.outreach.unsubscribed).toBe(true);expect(out.outreach.suppression[0].source.id).toBe("old-stop");expect(out.outreach.unsubscribeSources[0].id).toBe("old-lead");expect(out.communications.find(c=>c.source.id==="old-unsubscribe").campaignId).toBe(OLD);expect(out.outreach.advisoryBlocks).toContain("unsubscribe_recorded");expect(out.holdRecommended).toBe(true);expect(f.tables).toEqual(before);edgeOutputs.historicalStop=out;
});
it.each(["regex","llm"])("exposes recorded %s classification method and confidence without verifying intent or inventing an actor",async method=>{
 const f=scenarios().C;Object.assign(f.tables.messages[1],{classification_method:method,classification_confidence:0.84});const out=await read(f);const c=out.communications.find(c=>c.direction==="inbound");expect(c.classificationProvenance).toMatchObject({kind:"recorded_label",intentVerified:false,method,actor:null,confidence:0.84,availability:"recorded"});expect(c.classificationProvenance.source).toEqual(c.source);expect(out.outreach.latestReply.classificationProvenance).toEqual(c.classificationProvenance);
});
it("explicitly exposes unavailable classification provenance without guessing human or AI origin",async()=>{
 const out=await read(scenarios().C);const c=out.communications.find(c=>c.direction==="inbound");expect(c.classificationProvenance).toMatchObject({kind:"recorded_label",intentVerified:false,method:null,actor:null,confidence:null,availability:"unavailable"});expect(out.outreach.latestReply.classificationProvenance).toEqual(c.classificationProvenance);
 expect(SOURCES.messages.columns.split(",")).toEqual(expect.arrayContaining(["classification_method","classification_confidence"]));
});
it("does not let a contradictory classification replace original wording or grant action authority",async()=>{
 const f=scenarios().C;Object.assign(f.tables.messages[1],{body_text:"Do not contact me again.",classification:"interested",classification_method:"llm",classification_confidence:0.99});const out=await read(f);expect(out.communications.find(c=>c.direction==="inbound").body.text).toBe("Do not contact me again.");expect(out.outreach.latestReply.classificationProvenance.intentVerified).toBe(false);expect(out.holdRecommended).toBe(true);expect(out.authority.dispatchAuthorized).toBe(false);
});
it("exposes Devon's two sequence discrepancies with original state and source evidence intact",async()=>{
 const f=scenarios().D,before=structuredClone(f.tables);const out=await read(f);expect(out.status).toBe("conflicting");expect(out.reasonCodes).toEqual(expect.arrayContaining(["accepted_message_with_zero_step","completed_enrollment_has_next_action"]));expect(out.inconsistencies).toHaveLength(2);expect(out.inconsistencies.every(i=>i.enrollmentSource.table==="sequence_enrollments")).toBe(true);expect(out.outreach.sequences.find(s=>s.source.id==="new-enrollment").currentStep).toBe(0);expect(out.outreach.sequences.find(s=>s.source.id==="old-enrollment").nextActionAt).not.toBeNull();expect(out.holdRecommended).toBe(true);expect(f.tables).toEqual(before);
});
it("does not flag a consistent accepted-step and completed enrollment with no next action",async()=>{
 const f=scenarios().D;f.tables.sequence_enrollments[0].next_action_at=null;f.tables.sequence_enrollments[1].current_step=1;const out=await read(f);expect(out.status).toBe("complete");expect(out.inconsistencies).toEqual([]);
});
it("retains missing step lineage as unknown rather than inventing the message's step",async()=>{
 const out=await read(scenarios().B);expect(out.communications[0].step).toBeNull();expect(out.inconsistencies).toEqual([]);
});
it("complete and checked-empty contexts never authorize composition or dispatch or assert external absence",async()=>{
 const out=await read(scenarios().A);expect(out.status).toBe("complete");expect(out.holdRecommended).toBe(false);expect(out.authority).toEqual({readOnly:true,compositionAuthorized:false,dispatchAuthorized:false,eligibilityEnforcedHere:false});expect(out.limitations.join(" ")).toContain("external correspondence not checked");expect(out.limitations.join(" ")).toContain("no recorded reply is not proof of no reply");expect(out.limitations.join(" ")).toContain("not database immutability");
});
it("captures additional acceptance edge-case outputs only when explicitly requested",async()=>{
 if(process.env.EDDY_CAPTURE_CONTEXT_PHASE1==="1"){const {writeFileSync}=await import("node:fs");writeFileSync("docs/tracking/evidence/2026-12-13-conversation-context-phase1/EDGE_CONTEXT_OUTPUTS.json",JSON.stringify({scope:"Fictional local acceptance edge cases only",outputs:edgeOutputs},null,2)+"\n");}
});

it("normalizes identical inbound receipt retries while retaining both source references",async()=>{
 const f=scenarios().C;const reply=f.tables.messages[1];f.tables.messages.push({...reply,id:"retry-reply",created_at:NOW});const out=await read(f);expect(out.communications.filter(c=>c.direction==="inbound")).toHaveLength(1);expect(out.correspondenceCount).toBe(2);expect(out.outreach.latestReply.classificationProvenance.intentVerified).toBe(false);expect(out.holdRecommended).toBe(true);
});
it("does not merge a shared provider receipt with contradictory recipient evidence",async()=>{
 const out=await read(fixture({messages:[message("a",{provider_message_id:"same"}),message("b",{provider_message_id:"same",to_addresses:["old@example.invalid"]})]}));expect(out.status).toBe("conflicting");expect(out.communications).toHaveLength(2);expect(out.reasonCodes).toContain("conflicting_receipt_content");
});
it("flags a source-linked finalized message step ahead of enrollment progress",async()=>{
 const f=scenarios().B;f.tables.outreach_drafts.push({id:"step-two",prospect_id:PERSON,sequence_enrollment_id:"enrollment-1",sequence_step:2,provider_message_id:"receipt-b",subject:"S",body_text:"B",status:"review",created_at:NOW});const out=await read(f);expect(out.reasonCodes).toContain("accepted_message_ahead_of_enrollment");expect(out.inconsistencies[0].communicationSources[0].id).toBe("b");expect(out.communications.find(c=>c.source.id==="b").step).toBe(2);
});
it("does not mistake a pending accepted-attempt projection for a finalized message-step conflict",async()=>{
 const f=scenarios().B;f.tables.messages=[];f.tables.sequence_enrollments[0].current_step=0;f.tables.outreach_drafts=[{id:"draft",prospect_id:PERSON,sequence_enrollment_id:"enrollment-1",subject:"S",body_text:"B",status:"sending",created_at:NOW}];f.tables.marketing_email_attempts=[{id:"attempt",prospect_id:PERSON,kind:"prospecting",source_id:"draft",sequence_enrollment_id:"enrollment-1",message:{to:"jordan@example.invalid",subject:"S",text:"B"},status:"accepted",provider_message_id:"r",accepted_at:NOW,created_at:NOW}];const out=await read(f);expect(out.status).toBe("complete");expect(out.inconsistencies).toEqual([]);expect(out.authority.dispatchAuthorized).toBe(false);
});
