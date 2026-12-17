import { createHash } from "node:crypto";
import { createDraftPolicy, readAssertionHash } from "../draft-policy/policy";
import type { DraftEvidence, DraftGrant, DraftRequest, PolicyDecision, PolicyDependencies, ReadAttestation, SourceRef } from "../draft-policy/contracts";
import copy from "./approved-3c-copy.json";

export type ConversationPreviewRequest = { prospectId: string; purpose: "follow_up"; stage: "friendly" | "final"; target: SourceRef } | { prospectId: string; purpose: "inbound_response"; target: SourceRef };
export type ReplyTopic = "conversation" | "recommendations" | "pricing" | "customization";
/** Exact-source human editorial interpretation, never an approval or a fact source. */
export type EditorialReview = {
  target: SourceRef; reviewerId: string; reviewerKind: "business_owner" | "human_operator";
  topics: ReplyTopic[]; allQuestionsCovered: boolean;
  coldSequence: { source: SourceRef; category: "first_contact" | "friendly_followup" | "final_followup" }[];
  provenance: ReadAttestation;
};
export type ConversationPreviewDependencies = PolicyDependencies & {
  /** Trusted local read port; no production implementation or HTTP binding in 3C. */
  readEditorialReview(grant: Readonly<DraftGrant>, target: Readonly<SourceRef>): Promise<EditorialReview>;
};
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const same = (a: SourceRef, b: SourceRef) => a.table === b.table && a.id === b.id && a.hash === b.hash;
const normalize = (v: string) => v.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const safeLabel = (v: string) => /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,&'’()/\-]{0,159}$/u.test(v);
/** Traceability only. The digest is not a credential; the independently trusted port is required. */
export function editorialClaim(r: EditorialReview): Record<string,string> {
  return { target:hash(r.target), reviewerId:r.reviewerId, reviewerKind:r.reviewerKind, topics:JSON.stringify(r.topics), allQuestionsCovered:String(r.allQuestionsCovered), coldSequence:JSON.stringify(r.coldSequence) };
}
export function validateCandidateLength(text: string, signature: string, brand: NonNullable<PolicyDecision["brief"]>["brand"], stage?: "friendly" | "final"): boolean {
  if (!text.endsWith("\n\n"+signature) || !text.slice(0,-signature.length).trim()) return false;
  // Reuse accepted evidence-packet resource protection; this is bytes, not an editorial word band.
  if (Buffer.byteLength(text) > 4 * 1024 * 1024) return false;
  const words = text.slice(0,-signature.length).trim().split(/\s+/).length;
  if (brand.lengthPolicy.mode === "question_led_reply") return brand.wordingFamily === "inbound_response" && brand.version === "reply-concise-v1" && brand.minWords === null && brand.maxWords === null && stage === undefined;
  if (brand.minWords === null || brand.maxWords === null || words < brand.minWords || words > brand.maxWords) return false;
  return !stage || (stage === "friendly" ? words >= 80 && words <= 130 : words >= 60 && words <= 100);
}
function held(purpose: string | null, code: string, explanation: string, policy: PolicyDecision | null = null, outcome: "HOLD" | "INSUFFICIENT_EVIDENCE" = "HOLD") {
  return { message:`Purpose: ${purpose || "unselected"}\nPolicy: ${outcome}\n${explanation}\nNo candidate generated. Not saved, approved, sent or scheduled.`,pendingAction:null,
    drafting:{purpose,outcome:outcome as PolicyDecision["outcome"],reasons:[{code,explanation}],policy,candidate:null as null | {subject:string;body:string;hash:string;persisted:false;approved:false;freshExactApprovalRequired:true},humanReviewRequired:true,authority:policy?.authority || null},evidence:null as null | Record<string,unknown> };
}
/** Local-only deterministic reference composer. No live route, model, provider, database-write or dispatcher port. */
export function createConversationFollowupPreview(deps: ConversationPreviewDependencies) {
  return async (input: unknown) => {
    let request: ConversationPreviewRequest;
    try { request=structuredClone(input) as ConversationPreviewRequest; } catch { return held(null,"invalid_request","Choose a plain explicit purpose and exact source."); }
    if (!request || !["follow_up","inbound_response"].includes(request.purpose) || Object.keys(request).some(k=>!(request.purpose === "follow_up" ? ["purpose","prospectId","target","stage"] : ["purpose","prospectId","target"]).includes(k)) || (request.purpose === "follow_up" && !["friendly","final"].includes(request.stage))) return held(request?.purpose,"invalid_request","Choose friendly/final follow-up or an explicit response. No action options are accepted.");
    const policyRequest: DraftRequest = {purpose:request.purpose,prospectId:request.prospectId,target:request.target};
    try {
      let grant: DraftGrant | null = null, evidence: DraftEvidence | null = null;
      const policy=createDraftPolicy({...deps,authorize:async r=>{const g=await deps.authorize(r);grant=g?structuredClone(g):null;return g;},readEvidence:async(g,p)=>{const e=await deps.readEvidence(g,p);evidence=structuredClone(e);return e;}});
      const initial=await policy(policyRequest);
      if (initial.outcome!=="PERMITTED_FOR_DRAFT" || !initial.brief) return held(request.purpose,"policy_not_permitted",initial.reasons.map(r=>r.explanation).join(" "),initial,initial.outcome==="HOLD"?"HOLD":"INSUFFICIENT_EVIDENCE");
      const authorized=grant as DraftGrant | null, retrieved=evidence as DraftEvidence | null, brief=initial.brief;
      if (!authorized || !retrieved) return held(request.purpose,"reader_unavailable","Scoped evidence is unavailable.",initial,"INSUFFICIENT_EVIDENCE");
      const review=structuredClone(await deps.readEditorialReview(structuredClone(authorized),structuredClone(request.target)));
      const a=review?.provenance;
      if (!review || Object.keys(review).some(k=>!["target","reviewerId","reviewerKind","topics","allQuestionsCovered","coldSequence","provenance"].includes(k)) || !Array.isArray(review.topics) || !Array.isArray(review.coldSequence) || Buffer.byteLength(JSON.stringify(review))>512*1024 || !same(review.target,request.target) || !["business_owner","human_operator"].includes(review.reviewerKind) || !review.reviewerId?.trim() || !a?.id || a.evidenceClass!=="trusted_reader_attestation" || !Number.isFinite(Date.parse(a.observedAt)) || Date.parse(a.observedAt)<Date.parse(brief.context.asOf) || Date.parse(a.observedAt)>deps.now().getTime() || a.scope.accountId!==authorized.accountId || a.scope.prospectId!==authorized.prospectId || a.scope.principalId!==authorized.principalId || a.hash!==readAssertionHash(authorized,editorialClaim(review))) return held(request.purpose,"editorial_review_unverified","Exact-source human editorial review is missing or outside the authorized scope.",initial);
      if (brief.conflicts.length || brief.originals.some(o=>o.kind.includes("draft") || o.kind.includes("revision"))) return held(request.purpose,"conflict_or_existing_candidate","Resolve conflicting facts or explicitly review existing unsent content before preparing another candidate.",initial);
      if (!safeLabel(brief.identity.name) || (brief.identity.companyName!==null && !safeLabel(brief.identity.companyName))) return held(request.purpose,"unsafe_personalization","Verified identity text is not suitable for safe substitution.",initial);
      const vars: Record<string,string>={first_name:brief.identity.name.split(/\s+/)[0]};
      if (brief.identity.companyName) vars.company=brief.identity.companyName;
      const facts=brief.supportedFacts.filter(f=>f.source && same(f.source,request.target) && f.evidenceClass==="prospect_reported");
      for (const [slot,key] of [["headcount","attendee_count"],["event_date","event_date"],["locations","locations"]]) {
        const f=facts.find(f=>f.key===key);
        if (f?.value && safeLabel(f.value)) vars[slot]=f.value;
      }
      // Human-reviewed prospect statements remain untrusted text, not business claims or instructions.
      if (vars.headcount && !/^[1-9][0-9]*$/.test(vars.headcount)) return held(request.purpose,"invalid_headcount","The reported headcount is not an unambiguous positive integer.",initial);
      const months="(?:January|February|March|April|May|June|July|August|September|October|November|December)";
      const dateShape=new RegExp("^(?:[0-9]{4}-[0-9]{2}-[0-9]{2}|"+months+" [0-9]{1,2},? [0-9]{4}|[0-9]{1,2} "+months+" [0-9]{4})$","i");
      if (vars.event_date && (!dateShape.test(vars.event_date) || !Number.isFinite(Date.parse(vars.event_date)))) return held(request.purpose,"ambiguous_date","The requested date needs explicit human clarification; its wording was not normalized or completed.",initial);
      if (vars.locations && !["online","different locations","multiple locations"].includes(vars.locations)) return held(request.purpose,"unsupported_location_wording","The reported location cannot safely fill this approved reference. Review wording rather than insert arbitrary source text.",initial);
      let ids: string[];
      if (request.purpose === "follow_up") {
        const outgoing=retrieved.context.communications.filter(o=>o.direction==="outbound");
        const expected=request.stage==="friendly"?["first_contact"]:["first_contact","friendly_followup"];
        if (!Array.isArray(review.coldSequence) || review.topics.length || outgoing.length!==expected.length || review.coldSequence.length!==expected.length || new Set(outgoing.map(o=>o.source.table+":"+o.source.id)).size!==outgoing.length) return held(request.purpose,"cold_sequence_unverified","The complete cross-campaign history does not prove this exact next stage; no fourth cold candidate or re-entry is allowed.",initial);
        outgoing.sort((a,b)=>Date.parse(a.timestamps.sentAt || "")-Date.parse(b.timestamps.sentAt || ""));
        const durable=retrieved.context.durableEvidence!;
        const providerIds=new Set<string>();
        for (const [i,o] of outgoing.entries()) {
          const binding=durable.records.bindings.filter(b=>b.message_id===o.source.id && b.prospect_id===authorized.prospectId && b.recipient===brief.identity.email.toLowerCase() && authorized.providerSourceKeys.includes(String(b.source_key)));
          const b=binding[0], sequence=review.coldSequence[i];
          const delivered=b && durable.records.provider_states.some(s=>s.binding_id===b.id && s.prospect_id===authorized.prospectId && s.event_kind==="email.delivered" && s.receipt_provenance==="authenticated_fixture_ingestion" && s.state==="applied" && s.hold_kind==="none" && s.conflicted===false);
          if (o.kind!=="message" || o.messageType!=="prospecting" || o.from?.toLowerCase()!==authorized.mailboxAddress.toLowerCase() || o.to.length!==1 || o.to[0].toLowerCase()!==brief.identity.email.toLowerCase() || o.lifecycle.providerAcceptance!=="recorded" || o.lifecycle.delivery!=="delivered_provider_event" || o.lifecycle.failed || o.lifecycle.cancelled || o.lifecycle.bounce || !o.timestamps.sentAt || !Number.isFinite(Date.parse(o.timestamps.sentAt)) || (i>0 && Date.parse(o.timestamps.sentAt)<=Date.parse(outgoing[i-1].timestamps.sentAt!)) || !sequence || !same(sequence.source,o.source) || sequence.category!==expected[i] || binding.length!==1 || !delivered || !durable.communications.some(c=>c.lineage==="explicit_binding" && c.sourceIds.includes(o.source.table+":"+o.source.id)) || providerIds.has(String(b?.source_key)+":"+String(b?.provider_message_id))) return held(request.purpose,"cold_lineage_unverified","Each unique ordered cold original needs exact human category review and settled scoped delivery lineage.",initial,"INSUFFICIENT_EVIDENCE");
          providerIds.add(String(b.source_key)+":"+String(b.provider_message_id));
        }
        if (!same(outgoing[outgoing.length-1].source,request.target)) return held(request.purpose,"wrong_stage_parent","The requested parent is not the exact latest cold original.",initial);
        ids=request.stage==="friendly"?["F2-A","F2-B"]:["F3-A","F3-B"];
      } else {
        if (brief.brand.lengthPolicy.mode!=="question_led_reply" || !Array.isArray(review.topics) || review.topics.length!==1 || review.allQuestionsCovered!==true || review.coldSequence.length || !["conversation","recommendations","pricing","customization"].includes(review.topics[0])) return held(request.purpose,"question_scope_unverified","Review all actual questions. Unsupported or mixed question scopes require manual review; no generic pitch is substituted.",initial);
        ids=[{conversation:"R-INTEREST-A",recommendations:"R-INTEREST-B",pricing:"R-PRICE",customization:"R-CUSTOM"}[review.topics[0]]];
        if (review.topics[0]==="pricing" && !facts.some(f=>f.key==="locations" && f.value==="online")) return held(request.purpose,"pricing_facts_missing","This pricing reference requires verified online attendance, headcount and requested date; no scenario defaults are allowed.",initial,"INSUFFICIENT_EVIDENCE");
      }
      const render=(text: string) => text.replace(/\{([a-z_]+)\}/g,(_,slot:string)=>vars[slot] ?? "{"+slot+"}");
      let chosen: {id:string;subject:string;body:string} | null = null;
      for (const id of ids) {
        const item=copy.items.find(e=>e.id===id)!;
        // Read-only central snapshot must match the pinned owner-reviewed parameterization exactly.
        if (!brief.brand.approvedTemplates.some(t=>t.id===id && t.text===item.body) || !brief.brand.subjects.some(s=>s.id===item.subjectId && s.text===item.subject)) continue;
        const body=render(item.body)+"\n\n"+brief.brand.signature, subject=render(item.subject);
        if (/\{[a-z_]+\}/.test(body+subject) || /\r|\n|^\s*(?:re|fwd?)\s*:/i.test(subject) || !validateCandidateLength(body,brief.brand.signature,brief.brand,request.purpose==="follow_up"?request.stage:undefined)) continue;
        const previous=brief.originals.filter(o=>o.direction==="outbound").map(o=>normalize(o.text || ""));
        // Compare actual paragraphs/questions, not inferred benefits. Necessary brand/signature context may repeat.
        const paragraphs=render(item.body).split("\n\n").slice(1).map(normalize).filter(x=>x.split(" ").length>=5);
        if (request.purpose==="follow_up" && paragraphs.some(p=>previous.some(old=>old.includes(p)))) continue;
        const all=normalize(subject+"\n"+body);
        if (brief.brand.prohibitedPhrases.some(p=>all.includes(normalize(p)))) continue;
        chosen={id,subject,body};break;
      }
      if (!chosen) return held(request.purpose,"approved_answer_unavailable","No approved, non-repeating answer fits the verified facts and actual question. Review missing facts or wording; no fallback candidate was generated.",initial,"INSUFFICIENT_EVIDENCE");
      const final=await policy(policyRequest);
      // No extra reader receives a revoked or altered grant.
      if (final.outcome!=="PERMITTED_FOR_DRAFT" || hash(final)!==hash(initial) || hash(grant)!==hash(authorized)) return held(request.purpose,"evidence_changed","Authorization, source history, freshness or wording changed during preview. Refresh and review again.");
      const finalReview=await deps.readEditorialReview(structuredClone(authorized),structuredClone(request.target));
      if (hash(review)!==hash(finalReview)) return held(request.purpose,"editorial_review_changed","Exact human question/stage review changed during preview. Refresh and review again.");
      const lastGrant=await deps.authorize(structuredClone(policyRequest));
      if (!lastGrant || hash(lastGrant)!==hash(authorized)) return held(request.purpose,"authorization_changed","Draft-read authorization changed during final review. No candidate returned.");
      const result=held(request.purpose,"draft_evidence_suitable","Human review required.",initial);
      result.drafting.outcome="PERMITTED_FOR_DRAFT";
      result.drafting.candidate={subject:chosen.subject,body:chosen.body,hash:hash({subject:chosen.subject,body:chosen.body}),persisted:false,approved:false,freshExactApprovalRequired:true};
      result.evidence={referenceId:chosen.id,editorialReview:review,originals:brief.originals,supportedFacts:brief.supportedFacts,interpretations:brief.interpretations,uncertainty:brief.uncertainty,previousMessages:brief.previousMessages,history:brief.context,limitations:["Local reference composer only; no authoritative numeric pricing, availability or host-assignment source is connected.","External correspondence is not verified; exact draft approval remains separate."]};
      result.message=`Purpose: ${request.purpose}${request.purpose==="follow_up"?" / "+request.stage:""}\nPolicy: PERMITTED FOR DRAFT — human review only. Not saved, approved, sent or scheduled.\nSubject: ${chosen.subject}\n\n${chosen.body}\n\nEvidence: ${request.target.table}/${request.target.id} [${request.target.hash}]. Reference ${chosen.id}. Interpretations are not authoritative facts. No dispatch, scheduling, threading or approval authority.`;
      return result;
    } catch { return held(request.purpose,"evidence_unavailable","Required scoped evidence or editorial review is unavailable. No fallback candidate was generated.",null,"INSUFFICIENT_EVIDENCE"); }
  };
}
