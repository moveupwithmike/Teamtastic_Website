import { vi } from 'vitest';
import { policyFixture, bindReadAssertions, reviewFact, POLICY_NOW } from './draft-policy-fixtures';
import { editorialClaim } from '@/lib/server/draft-preview/conversation-preview';
import { readAssertionHash } from '@/lib/server/draft-policy/policy';
import copy from '@/lib/server/draft-preview/approved-3c-copy.json';
export function approvedPreviewBrand(brand){
 brand.entries=brand.entries.filter(e=>!e.tags.some(t=>/^role:(reply|follow-up)-/.test(t)));
 for(const prefix of ['follow-up','reply']){
 const version=prefix==='reply'?'reply-concise-v1':'follow-up-3c-v1';
 const add=(id,role,body,extra=[])=>brand.entries.push({id,kind:role==='guideline'?'rule':'phrase',label:'Local approved-reference fixture only',body,tags:['brand:teamtastic','channel:email','version:'+version,'role:'+prefix+'-'+role,...extra],enabled:true,approved_by:'Fictional local fixture metadata, never an individual draft approval',approved_at:POLICY_NOW});
 const items=copy.items.filter(e=>prefix==='reply'?e.id.startsWith('R-'):e.id.startsWith('F'));
 add(prefix+'-guideline','guideline','Owner-approved local 3C wording; no sending permission',prefix==='reply'?['length-policy:question-led','subject-count:4']:['min-words:60','max-words:130','subject-count:4']);
 add(prefix+'-signature','signature',copy.signature);
 for(const item of items){add(item.id,'template',item.body);add(item.subjectId,'subject',item.subject);}
 }
 return brand;
}
/** @param {'friendly'|'final'|import('@/lib/server/draft-preview/conversation-preview').ReplyTopic} kind */
export async function conversationPreviewFixture(kind='friendly', options={}){
 const reply=!['friendly','final'].includes(kind);
 const f=await policyFixture(reply?'inbound_response':'follow_up',{inboundText:options.inboundText || ({conversation:'Could we have a conversation about a possible event? What details do you need?',recommendations:'Could you suggest two ideas for 25 colleagues joining from different locations?',pricing:'Could you quote 30 people joining online on February 20, 2027? We have not chosen a time yet.',customization:'Can we add company trivia, our logo and custom awards? Is Michael the host?'}[kind])});
 approvedPreviewBrand(f.brand);
 const c=f.evidence.context;
 if(kind==='final'){
  const o=structuredClone(c.communications.find(o=>o.direction==='outbound'));o.source.id='sent2';o.source.hash='2'.repeat(64);o.subject='Earlier friendly note';o.timestamps.sentAt='2026-12-03T10:00:00Z';o.body.text=copy.items.find(e=>e.id==='F2-A').body.replace('{first_name}','Jordan').replace('{company}','Fictional Example Co');
  c.communications.push(o);f.request.target=structuredClone(o.source);
  const d=c.durableEvidence;d.records.bindings.push({...structuredClone(d.records.bindings[0]),id:'binding2',message_id:'sent2',provider_message_id:'receipt-sent2'});d.records.provider_states.push({...structuredClone(d.records.provider_states[0]),event_id:'delivery2',binding_id:'binding2'});const linked=structuredClone(d.communications[0]);linked.sourceIds=['messages:sent2'];d.communications.push(linked);
 }
 if(reply){const source=f.request.target;
 const vals=kind==='pricing'?[['attendee_count','30'],['locations','online'],['event_date','February 20, 2027']]:kind==='recommendations'?[['attendee_count','25'],['locations','different locations']]:[];
 f.evidence.facts=vals.map(([key,value])=>reviewFact(f.evidence,{id:'reported-'+key,key,value,evidenceClass:'prospect_reported',source,excerpt:value}));}
 /** @type {import('@/lib/server/draft-preview/conversation-preview').EditorialReview} */
 const review={target:structuredClone(f.request.target),reviewerId:'fictional-owner',reviewerKind:'business_owner',topics:reply?[/** @type {import('@/lib/server/draft-preview/conversation-preview').ReplyTopic} */ (kind)]:[],allQuestionsCovered:reply,coldSequence:reply?[]:c.communications.filter(o=>o.direction==='outbound').sort((a,b)=>a.timestamps.sentAt.localeCompare(b.timestamps.sentAt)).map((o,i)=>({source:structuredClone(o.source),category:i===0?'first_contact':'friendly_followup'})),provenance:null};
 function attest(){review.provenance={id:'fictional-editorial-review',scope:structuredClone(f.evidence.scope),observedAt:POLICY_NOW,evidenceClass:'trusted_reader_attestation',hash:readAssertionHash(f.evidence.scope,editorialClaim(review))};}
 attest();bindReadAssertions(f.evidence);
 const deps={...f.deps,readEditorialReview:vi.fn(async()=>structuredClone(review))};
 return {...f,deps,review,attest,request:/** @type {import('@/lib/server/draft-preview/conversation-preview').ConversationPreviewRequest} */ ({...f.request,...(reply?{}:{stage:kind})})};
}
