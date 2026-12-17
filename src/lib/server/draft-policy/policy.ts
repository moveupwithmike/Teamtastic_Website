import { createHash } from "node:crypto";
import { brandContract } from "./brand";
import { DRAFT_PURPOSES, FACT_KEYS } from "./contracts";
import type { DraftRequest, DraftGrant, DraftEvidence, PolicyDependencies, PolicyDecision, PolicyReason, SourceRef, FactKey, ProspectFact, WordingFamily, DraftBrief, ReadAttestation } from "./contracts";
import type { Communication, Purpose, Source } from "../conversation-context/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA = /^[a-f0-9]{64}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const nonempty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 512;
const refValid = (v: unknown): v is SourceRef => !!v && typeof v === "object" && nonempty((v as SourceRef).table) && nonempty((v as SourceRef).id) && typeof (v as SourceRef).hash === "string" && SHA.test((v as SourceRef).hash);
const ref = (s: SourceRef): SourceRef => ({ table: s.table, id: s.id, hash: s.hash });
const same = (a: SourceRef, b: SourceRef) => a.table === b.table && a.id === b.id && a.hash === b.hash;
const key = (s: SourceRef) => s.table + ":" + s.id;
const date = (s: unknown) => typeof s === "string" && Number.isFinite(Date.parse(s)) ? Date.parse(s) : NaN;
const email = (s: string) => s.trim().toLowerCase();
const mapping: Record<DraftRequest["purpose"], Purpose> = { first_contact: "first_contact", revise_unsent: "relationship_review", follow_up: "no_reply_followup", inbound_response: "recipient_response" };
const authority = () => ({ readOnly: true as const, compositionAuthorized: false as const, dispatchAuthorized: false as const, schedulingAuthorized: false as const, approvalReuseAuthorized: false as const, suppressionBypassAuthorized: false as const, threadReassignmentAuthorized: false as const, campaignReentryAuthorized: false as const });
const reason = (code: string, explanation: string, sources: SourceRef[] = []): PolicyReason => ({ code, explanation, sources: sources.map(ref) });
function decision(outcome: PolicyDecision["outcome"], purpose: DraftRequest["purpose"] | null, reasons: PolicyReason[], brief: DraftBrief | null = null): PolicyDecision {
  return structuredClone({ version: "phase3a-policy-v1", outcome, purpose, reasons: [...reasons].sort((a,b) => a.code.localeCompare(b.code)), brief, humanReviewRequired: true, authority: authority() });
}
function request(value: unknown): DraftRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const r = value as DraftRequest;
  if (Object.keys(r).some(k => !["purpose","prospectId","target","revisionId","basis","requiredFacts"].includes(k)) || !DRAFT_PURPOSES.includes(r.purpose) || typeof r.prospectId !== "string" || !UUID.test(r.prospectId)) return null;
  if (r.requiredFacts !== undefined && (!Array.isArray(r.requiredFacts) || r.requiredFacts.length > FACT_KEYS.length || new Set(r.requiredFacts).size !== r.requiredFacts.length || r.requiredFacts.some(k => !FACT_KEYS.includes(k)))) return null;
  if (r.purpose === "first_contact" && (r.target !== undefined || r.revisionId !== undefined || r.basis !== undefined)) return null;
  if (r.purpose !== "first_contact" && !refValid(r.target)) return null;
  if (r.purpose === "revise_unsent" ? !nonempty(r.revisionId) : r.revisionId !== undefined || r.basis !== undefined) return null;
  if (r.basis !== undefined && !refValid(r.basis)) return null;
  return { prospectId:r.prospectId.toLowerCase(),purpose:r.purpose,...(r.requiredFacts?{requiredFacts:[...r.requiredFacts]}:{}),...(r.target?{target:ref(r.target)}:{}),...(r.revisionId?{revisionId:r.revisionId}:{}),...(r.basis?{basis:ref(r.basis)}:{}) } as DraftRequest;
}
/** Traceability digest of a trusted read assertion, not a signature or permission token. */
export function readAssertionHash(scope: Pick<DraftGrant,"prospectId"|"accountId"|"principalId">, claim: Record<string,string|null>): string {
  return createHash("sha256").update(JSON.stringify([scope.prospectId,scope.accountId,scope.principalId,Object.keys(claim).sort().map(k=>[k,claim[k]])])).digest("hex");
}
function attested(a: ReadAttestation | null, grant: DraftGrant, now: number, claim: Record<string,string|null>): boolean {
  return !!a && a.evidenceClass === "trusted_reader_attestation" && nonempty(a.id) && SHA.test(a.hash) && date(a.observedAt) <= now && a.scope?.accountId === grant.accountId && a.scope.prospectId === grant.prospectId && a.scope.principalId === grant.principalId && a.hash === readAssertionHash(grant,claim);
}
/** No composition or persistence port exists. Existing composers do not import this module. */
export function createDraftPolicy(deps: PolicyDependencies) {
  return async function assessDraft(input: unknown): Promise<PolicyDecision> {
    let r: DraftRequest | null;
    try { r = request(input); } catch { r = null; }
    if (!r) return decision("HOLD", null, [reason("invalid_request", "Choose one explicit supported purpose and exact target. Requests cannot include action authority.")]);
    let grant: DraftGrant | null;
    try { grant = await deps.authorize(structuredClone(r)); } catch { grant = null; }
    if (!grant || grant.prospectId !== r.prospectId || !nonempty(grant.accountId) || !nonempty(grant.principalId) || !["business_owner","human_operator"].includes(grant.principalKind) || grant.capability !== "prepare_local_draft_brief" || grant.localOnly !== true || !EMAIL.test(grant.mailboxAddress) || !Array.isArray(grant.providerSourceKeys)) return decision("HOLD", r.purpose, [reason("unauthorized", "An independently authorized owner and exact account/prospect scope are required.")]);
    try {
      const trustedGrant = structuredClone(grant);
      const now = deps.now().getTime();
      if (!Number.isFinite(now)) throw Error("clock");
      const evidence = await deps.readEvidence(structuredClone(trustedGrant), mapping[r.purpose]);
      if (Buffer.byteLength(JSON.stringify(evidence)) > 4 * 1024 * 1024) return decision("INSUFFICIENT_EVIDENCE", r.purpose, [reason("evidence_budget_exceeded", "The evidence exceeds the local brief budget. It was not silently shortened.")]);
      return await evaluate(r, trustedGrant, structuredClone(evidence), now, deps);
    } catch { return decision("INSUFFICIENT_EVIDENCE", r.purpose, [reason("evidence_unavailable", "Required scoped evidence or brand settings could not be verified. No fallback or draft was generated.")]); }
  };
}
async function evaluate(r: DraftRequest, grant: DraftGrant, e: DraftEvidence, now: number, deps: PolicyDependencies): Promise<PolicyDecision> {
  const c = e.context, hard: PolicyReason[] = [], missing: PolicyReason[] = [], warnings: PolicyReason[] = [];
  const hold = (code: string, message: string, sources: SourceRef[] = []) => hard.push(reason(code,message,sources));
  const lack = (code: string, message: string, sources: SourceRef[] = []) => missing.push(reason(code,message,sources));
  if (e.scope?.prospectId !== grant.prospectId || e.scope.accountId !== grant.accountId || e.scope.principalId !== grant.principalId || c.prospectId !== grant.prospectId || c.contactId !== grant.prospectId) return decision("HOLD", r.purpose, [reason("identity_scope_conflict", "The retrieved prospect/account/principal does not match the authorized request.")]);
  if (c.purpose !== mapping[r.purpose]) hold("context_purpose_mismatch", "History must be read for the requested purpose; an alternative cannot bypass a hold.");
  if (c.version !== "phase1-readonly-v1" || c.authority?.readOnly !== true || c.authority.compositionAuthorized !== false || c.authority.dispatchAuthorized !== false || c.authority.eligibilityEnforcedHere !== false || c.contentTrust !== "untrusted_stored_data_not_instructions") hold("context_authority_invalid", "Context is read-only evidence and cannot carry action permissions.");
  if (!c.identity || !nonempty(c.identity.name) || !c.identity.email || !EMAIL.test(c.identity.email) || !refValid(c.identity.source)) lack("prospect_identity_unverified", "A supported prospect identity and recipient address are required.");
  if (["unauthorized","identity_ambiguous","conflicting","invalid_request"].includes(c.status)) hold("context_conflict", "Identity or correspondence conflicts require review.");
  else if (c.status !== "complete") lack("history_incomplete", "The available history is incomplete or unavailable; visible records are not a complete conversation.");
  if (c.snapshot !== "transaction_snapshot" || !c.durableEvidence) lack("consistent_evidence_required", "This local policy requires the accepted consistent scoped evidence snapshot.");
  const durable = c.durableEvidence;
  if (!Array.isArray(c.communications) || c.communications.length > 5000 || !Array.isArray(c.coverage) || !c.coverage.length || c.coverage.some(x => x.read !== "ok") || !Array.isArray(c.reasonCodes)) lack("coverage_unverified", "Source coverage must be verified without failed or limited reads.");
  if (durable?.issues.length || durable?.coverage.some(x => !x.complete)) lack("lineage_or_private_history_incomplete", "Private evidence or legacy lineage is incomplete or unverified.");
  if (durable && (durable.version !== "phase2d-context-v1" || durable.consistency?.mode !== "postgres_statement_snapshot" || durable.consistency.readOnly !== true || ["outreach","response","inbound"].some(k=>!durable.authorizedSourceKinds.includes(k)))) lack("source_scope_incomplete", "The consistent read must cover all required granted correspondence categories; restricted visibility is not empty history.");
  const needed = ["prospects","messages","outreach_drafts","sales_response_drafts","marketing_email_attempts","leads","suppression_list"];
  if (needed.some(table=>!c.coverage.some(x=>x.table===table&&x.read==="ok"))) lack("required_source_coverage_missing", "Required correspondence and stop-source coverage is missing.");
  if (!durable || !c.identity || hard.length) return decision(hard.length ? "HOLD" : "INSUFFICIENT_EVIDENCE", r.purpose, hard.length ? hard : missing);
  const originals = c.communications;
  if (originals.some(x => x.prospectId !== grant.prospectId || !refValid(x.source) || x.untrustedContent !== true)) hold("foreign_or_untrusted_source", "Every original must belong to this exact prospect and retain source provenance.");
  if (originals.some(x => x.kind === "attempt") || durable.communications.some(x => x.lineage === "legacy_unverified" && originals.some(o => x.sourceIds.includes(key(o.source)) && o.kind === "attempt"))) lack("legacy_attempt_unverified", "Legacy attempts cannot prove exact approved content, absence of delivery, or retry eligibility.");
  if (durable.records.provider_sources.some(x => !grant.providerSourceKeys.includes(String(x.source_key))) || durable.records.bindings.some(x => !grant.providerSourceKeys.includes(String(x.source_key)))) hold("provider_account_conflict", "Provider evidence is outside the authorized account source scope.");
  const inbound = originals.filter(x => x.kind === "message" && x.direction === "inbound");
  const uncertainStopText = inbound.filter(x => /\b(?:please unsubscribe|unsubscribe me|remove me|stop emailing|stop contacting|do not contact|don['’]t email|not interested|no thanks)\b/i.test(x.body.text || ""));
  if (c.outreach.unsubscribed || c.outreach.suppression.length || c.outreach.unsubscribeSources.length || uncertainStopText.length || inbound.some(x => ["unsubscribe","not_interested","decline"].includes(x.classification || "")) || ["suppressed","not_interested","disqualified"].includes(c.identity.status || "")) hold("recipient_stop", "A stop, decline, suppression or possible stop wording requires a hold; a new purpose or campaign cannot clear it.", [...c.outreach.suppression.map(x => x.source), ...c.outreach.unsubscribeSources, ...uncertainStopText.map(x => x.source)]);
  if (c.outreach.hardBounceRecorded || originals.some(x => x.lifecycle.bounce !== null) || durable.advisoryHolds.some(x => x !== "approval_principal_not_currently_verified")) hold("bounce_or_recovery_hold", "Bounce, account review or incomplete event recovery must be resolved independently of drafting.");
  const allowedAdvisory = r.purpose === "inbound_response" || r.purpose === "revise_unsent" ? new Set(["inbound_received", ...(c.identity.status === "replied" ? ["recipient_status_review_required"] : [])]) : new Set<string>();
  if (c.outreach.advisoryBlocks.some(x => !allowedAdvisory.has(x))) hold("recorded_safety_hold", "The history contains a safety restriction that this draft policy cannot bypass.");
  const mailbox = e.mailbox;
  if (!mailbox || mailbox.status !== "current" || !attested(mailbox.source, grant, now,{status:mailbox.status,checkedAt:mailbox.checkedAt,coversThrough:mailbox.coversThrough,validUntil:mailbox.validUntil}) || !(date(mailbox.checkedAt) >= date(c.asOf) && date(mailbox.checkedAt) <= now && date(mailbox.coversThrough) >= date(c.asOf) && date(mailbox.coversThrough) <= date(mailbox.checkedAt) && date(mailbox.validUntil) >= now)) lack("mailbox_freshness_unknown", "Current reply coverage requires independent scoped read evidence; a complete database lookup alone is insufficient.");
  if (!Number.isFinite(date(c.asOf)) || date(c.asOf) > now) lack("context_time_unverified", "The context snapshot time cannot be verified.");
  const target = r.target ? originals.find(x => same(x.source, r.target!)) : null;
  if (r.target && !target) lack("target_lineage_missing", "The exact requested original/hash is not present in this prospect's context.", [r.target]);
  let revision: DraftBrief["revision"] = null;
  let family: WordingFamily = r.purpose === "follow_up" ? "follow_up" : r.purpose === "inbound_response" ? "inbound_response" : "first_contact";
  let effective: "first_contact" | "follow_up" | "inbound_response" = family;
  let basis: Communication | null = target || null;
  if (r.purpose === "revise_unsent" && target) {
    if (!["outreach_draft","response_draft"].includes(target.kind) || target.lifecycle.providerAcceptance !== "not_recorded" || target.timestamps.sentAt || target.lifecycle.scheduledAt || (!["draft","review","approved"].includes(target.recordedStatus || "") || target.lifecycle.failed || target.lifecycle.cancelled)) hold("not_an_editable_unsent_draft", "Revision requires an existing unsent, unreserved draft; uncertain or communicated content cannot be relabelled unsent.", [target.source]);
    const item = durable.records.items.find(x => x.source_id === target.source.id && x.prospect_id === grant.prospectId && (target.kind === "outreach_draft" ? x.source_kind === "outreach" : x.source_kind === "response"));
    const rev = durable.records.revisions.find(x => x.id === r.revisionId && x.item_id === item?.id && x.prospect_id === grant.prospectId);
    const head = durable.records.heads.find(x => x.item_id === item?.id && x.revision_id === r.revisionId && x.prospect_id === grant.prospectId);
    if (!item || !rev || !head || !["draft","review","approved"].includes(String(head.state))) lack("revision_lineage_unverified", "The requested current revision/head cannot be proven; historical approval is not reusable.");
    else {
      const category = String(rev.category);
      if ((target.kind === "outreach_draft" ? !["first_contact","friendly_followup","final_followup"].includes(category) : !["inbound_reply","inquiry_response"].includes(category)) || rev.hash_scheme !== "eddy-email-pg17-jsonb-v1" || !["human_edited","ai_generated","service_generated"].includes(String(rev.provenance))) lack("revision_category_unverified", "The existing revision's category is not supported.");
      else {
        const payload = rev.payload as Record<string,unknown>;
        const sender = payload?.from as { address?: string } | undefined;
        const replyTo = payload?.replyTo as { address?: string } | undefined;
        const recipients = payload?.to as { address?: string }[] | undefined;
        if (!sender?.address || email(sender.address) !== email(grant.mailboxAddress) || !replyTo?.address || email(replyTo.address) !== email(grant.mailboxAddress) || !Array.isArray(recipients) || recipients.length !== 1 || !recipients[0]?.address || email(recipients[0].address) !== email(c.identity.email!) || !Array.isArray(payload.cc) || payload.cc.length || !Array.isArray(payload.bcc) || payload.bcc.length) hold("draft_envelope_conflict", "The saved draft envelope must match this exact prospect and owned mailbox; aliases or additional participants require separate verified scope.");
        family = effective = category === "first_contact" ? "first_contact" : ["friendly_followup","final_followup"].includes(category) ? "follow_up" : "inbound_response";
        const approval = durable.currentApprovals.find(x => x.itemId === item.id && x.revisionId === rev.id);
        revision = { itemId: String(item.id), revisionId: String(rev.id), category, state: String(head.state), exactHistoricalApproval: approval?.exactCurrentApproval === true, approvalId: approval?.approvalId || null, originalPayload: structuredClone(rev.payload as Record<string, unknown>) };
        if (effective !== "first_contact") {
          basis = r.basis ? originals.find(x => same(x.source,r.basis!)) || null : null;
          if (!basis) lack("revision_basis_missing", "A follow-up/reply revision also needs its exact original sent/inbound basis.");
        } else if (r.basis) hold("unexpected_revision_basis", "An introduction revision cannot reassign its purpose through a message selector.");
      }
    }
  }
  if (effective === "first_contact") {
    if (inbound.length || originals.some(x=>x.kind==="message"&&x.direction==="outbound"&&(x.lifecycle.providerAcceptance==="recorded"||x.lifecycle.delivery==="delivered_provider_event")) || c.historyState === "recorded_history" || c.identity.status === "converted") hold("not_first_contact", "Recorded correspondence/customer history requires a different explicit purpose; no renewed first-contact sequence is authorized.");
    if (r.purpose === "first_contact" && originals.some(x => ["outreach_draft","response_draft"].includes(x.kind))) hold("existing_unsent_candidate", "An existing candidate should be explicitly revised, not treated as a previously sent message or duplicated silently.");
    if (c.historyState === "not_established") lack("empty_history_not_verified", "An inability to establish history is not verified empty history.");
  }
  if (c.holdRecommended && !c.outreach.advisoryBlocks.length && !durable.advisoryHolds.length) hold("unexplained_context_hold", "The reader recommends a hold without a recognized explanation; this layer cannot clear it.");
  if (effective === "follow_up") {
    if (inbound.length || c.outreach.latestReply) hold("reply_blocks_cold_followup", "Any recorded reply, including unknown or out-of-office, stops the generic no-reply purpose.", inbound.map(x => x.source));
    if (basis) {
      if (basis.kind !== "message" || basis.direction !== "outbound" || basis.messageType !== "prospecting") hold("wrong_followup_basis", "A follow-up must name a previously sent outbound original.");
      else if (basis.lifecycle.providerAcceptance !== "recorded" || basis.lifecycle.delivery !== "delivered_provider_event") lack("delivery_unverified", "Provider acceptance or a sent label alone does not establish confirmed delivery for this follow-up policy.", [basis.source]);
      const outbound = originals.filter(x => x.kind === "message" && x.direction === "outbound");
      if (outbound.some(x => x.lifecycle.providerAcceptance === "uncertain" || x.lifecycle.failed || !Number.isFinite(date(x.timestamps.sentAt)))) lack("outbound_state_unverified", "Uncertain prior outbound state or ordering prevents a reliable next follow-up.");
      if (outbound.some(x => date(x.timestamps.sentAt) > date(basis!.timestamps.sentAt))) hold("not_latest_sent_basis", "A newer recorded outbound message must be reviewed before following up on an older original.");
      if (!basis.timestamps.sentAt || !Number.isFinite(date(basis.timestamps.sentAt))) lack("sent_order_unverified", "A reliable original sent timestamp is required for the follow-up basis.");
      const binding = durable.records.bindings.find(x => x.message_id === basis!.source.id && x.prospect_id === grant.prospectId && x.recipient === email(c.identity!.email!) && grant.providerSourceKeys.includes(String(x.source_key)));
      const delivered = binding && durable.records.provider_states.some(x => x.binding_id === binding.id && x.prospect_id === grant.prospectId && x.event_kind === "email.delivered" && x.receipt_provenance === "authenticated_fixture_ingestion" && x.state === "applied" && x.hold_kind === "none" && x.conflicted === false);
      if (!binding || !delivered || !durable.communications.some(x => x.lineage === "explicit_binding" && x.sourceIds.includes(key(basis!.source)))) lack("sent_parent_lineage_unverified", "An explicit account/prospect/message/delivery binding is required; legacy lineage stays unverified.");
    }
  }
  if (effective === "inbound_response" && basis) {
    if (basis.kind !== "message" || basis.direction !== "inbound") hold("wrong_reply_basis", "A response must name the original inbound prospect reply.");
    if (!c.outreach.latestReply || !same(c.outreach.latestReply.source,basis.source)) hold("not_latest_applicable_reply", "Review the latest applicable reply before drafting an answer.");
    const review = e.replyReview;
    if (!review || !same(review.source,basis.source) || !["business_owner","human_operator"].includes(review.reviewerKind) || !nonempty(review.reviewerId) || !attested(review.provenance,grant,now,{sourceKey:key(review.source),sourceHash:review.source.hash,disposition:review.disposition,reviewerKind:review.reviewerKind,reviewerId:review.reviewerId})) lack("reply_intent_unverified", "A recorded/AI classification alone does not establish the reviewed purpose of this exact reply.");
    else if (review.disposition !== "question") hold("reply_requires_hold", "Out-of-office, reconnect, decline, opt-out or unknown intent requires review; no automatic reply or schedule is proposed.", [basis.source]);
    if (inbound.some(x=>!Number.isFinite(date(x.timestamps.receivedAt))) || inbound.filter(x=>date(x.timestamps.receivedAt)===date(basis!.timestamps.receivedAt)).length>1) lack("reply_order_ambiguous", "Missing or tied received timestamps do not prove the latest applicable reply.");
    if (!basis.timestamps.receivedAt || !Number.isFinite(date(basis.timestamps.receivedAt))) lack("reply_order_unverified", "The inbound reply time must be known before identifying the latest applicable request.");
  }
  if (basis && effective !== "first_contact") {
    const from = basis.direction === "inbound" ? c.identity.email! : grant.mailboxAddress;
    const to = basis.direction === "inbound" ? grant.mailboxAddress : c.identity.email!;
    if (!basis.from || email(basis.from) !== email(from) || basis.to.length !== 1 || email(basis.to[0]) !== email(to)) hold("correspondence_identity_conflict", "The selected original's actual sender/recipient does not match this account and prospect.");
    if (basis.body.availability !== "available" || !basis.body.text?.trim()) lack("original_body_missing", "The required original wording is unavailable; a draft or summary cannot replace it.", [basis.source]);
  }
  const unresolvedSources = originals.filter(x => x.body.availability === "missing" || !x.body.text?.trim());
  if (unresolvedSources.length) lack("history_body_missing", "Missing original wording could conceal relevant instructions or commitments.", unresolvedSources.map(x => x.source));
  const supported: ProspectFact[] = [], interpretations: ProspectFact[] = [], excluded = new Set<FactKey>();
  for (const [k,value,source] of [["prospect_name",c.identity.name,c.identity.source],["prospect_email",c.identity.email,c.identity.source],["company_name",c.identity.companyName,c.identity.companySource],["role",c.identity.role,c.identity.source]] as [FactKey,string|null,Source|null][]) if (value && source) supported.push({id:"recorded-identity:"+k,key:k,value,evidenceClass:"verified_record",source:ref(source),excerpt:null});
  if (!Array.isArray(e.facts) || !Array.isArray(e.marketing) || e.facts.length > 200 || e.marketing.length > 5000) lack("evidence_annotations_invalid", "Evidence annotations are unavailable or exceed the local policy limit.");
  else for (const f of e.facts) {
    if (!FACT_KEYS.includes(f.key) || !nonempty(f.id)) { lack("fact_contract_invalid", "A fact annotation has an unsupported contract."); continue; }
    if (f.evidenceClass === "unknown" || f.value === null) { excluded.add(f.key); warnings.push(reason("optional_fact_unknown:"+f.key,"This optional fact is unknown and is excluded from factual claims.")); continue; }
    if (f.evidenceClass === "interpretation") {
      const known = !f.source || [c.identity.source,c.identity.companySource,...originals.map(x=>x.source)].some(s=>s && refValid(f.source) && same(s,f.source));
      if (known) interpretations.push(structuredClone(f));
      else warnings.push(reason("interpretation_source_unverified", "An interpretation with an unrelated source is excluded from this prospect brief."));
      excluded.add(f.key); continue;
    }
    const original = f.source ? originals.find(x => same(x.source,f.source!)) : null;
    const field = f.key === "prospect_name" ? c.identity.name : f.key === "prospect_email" ? c.identity.email : f.key === "company_name" ? c.identity.companyName : f.key === "role" ? c.identity.role : null;
    const identitySource = f.key === "company_name" ? c.identity.companySource : c.identity.source;
    const recordOK = f.evidenceClass === "verified_record" && field !== null && f.value === field && !!f.source && !!identitySource && same(f.source,identitySource);
    const reviewed = !!f.review && ["business_owner","human_operator"].includes(f.review.reviewerKind) && nonempty(f.review.reviewerId) && !!f.source && attested(f.review.provenance,grant,now,{sourceKey:key(f.source),sourceHash:f.source.hash,field:f.key,value:f.value,excerpt:f.excerpt,reviewerKind:f.review.reviewerKind,reviewerId:f.review.reviewerId});
    const reportedOK = f.evidenceClass === "prospect_reported" && reviewed && original?.direction === "inbound" && nonempty(f.excerpt) && original.body.text?.includes(f.excerpt) && nonempty(f.value) && f.excerpt.includes(f.value);
    if (!recordOK && !reportedOK) { excluded.add(f.key); warnings.push(reason("fact_source_unverified:"+f.key,"This proposed fact lacks exact supporting original evidence and must not be claimed.",f.source && refValid(f.source)?[f.source]:[])); }
    else supported.push(structuredClone(f));
  }
  for (const k of excluded) if (supported.some(f=>f.key===k)) excluded.delete(k);
  for (const k of FACT_KEYS) {
    const facts = supported.filter(x => x.key === k);
    if (new Set(facts.map(x => x.value)).size > 1) { excluded.add(k); const conflict = reason("fact_conflict:"+k,"Conflicting prospect information must not be resolved by inventing an authoritative fact.",facts.flatMap(x=>x.source?[x.source]:[])); warnings.push(conflict); if (["prospect_name","prospect_email","company_name"].includes(k) || r.requiredFacts?.includes(k)) hard.push(conflict); }
    if (r.requiredFacts?.includes(k) && (excluded.has(k) || !facts.length)) lack("required_fact_missing:"+k,"This request requires a fact that is unknown, conflicting or unverified.");
  }
  const observations = e.marketing.filter(m => m.evidenceClass === "interpretation" && refValid(m.source) && originals.some(x => same(x.source,m.source) && [m.benefit,m.callToAction].every(v=>!v || (nonempty(v.value)&&nonempty(v.excerpt)&&x.body.text?.includes(v.excerpt)))));
  if (observations.length !== e.marketing.length) warnings.push(reason("marketing_observation_unverified","Unsupported benefit/CTA interpretations are excluded, never promoted into sent-message facts."));
  if (hard.length || missing.length) return decision(hard.length ? "HOLD" : "INSUFFICIENT_EVIDENCE",r.purpose,hard.length ? [...hard,...missing] : missing);
  let brand;
  try { brand = brandContract(await deps.readBrand(structuredClone(grant)),grant.accountId,family,new Date(now)); } catch { brand = null; }
  if (!brand) return decision("HOLD",r.purpose,[reason("wording_not_approved","The centrally approved wording/subject/signature policy for this exact drafting family is missing or invalid. Separate follow-up/reply approval is required.")]);
  const brief: DraftBrief = {
    version:"phase3a-draft-brief-v1",purpose:r.purpose,contextPurpose:mapping[r.purpose],
    identity:{prospectId:r.prospectId,accountId:grant.accountId,name:c.identity.name!,email:c.identity.email!,companyId:c.identity.companyId,companyName:c.identity.companyName},
    context:{asOf:c.asOf,digest:createHash("sha256").update(JSON.stringify(e)).digest("hex"),snapshot:c.snapshot,historyState:c.historyState,coverage:structuredClone(c.coverage),privateCoverage:structuredClone(durable.coverage),externalContactVerified:false,mailbox:structuredClone(e.mailbox)},
    originals:originals.map(x=>({source:ref(x.source),kind:x.kind,direction:x.direction,subject:x.subject,text:x.body.text,html:x.body.html,lifecycle:structuredClone(x.lifecycle),deliveryEvidence:x.deliveryEvents.map(d=>ref(d.source)),campaignId:x.campaignId,untrustedContent:true})),
    revision,providerEvidence:{correspondence:structuredClone(durable.communications),records:Object.fromEntries(["bindings","provider_sources","provider_states","provider_effects","delivery_evidence"].map(k=>[k,structuredClone(durable.records[k])]))},
    recipientConditions:{stops:[...c.outreach.suppression.map(x=>ref(x.source)),...c.outreach.unsubscribeSources.map(ref)],replySources:inbound.map(x=>ref(x.source)),advisoryHolds:[...c.outreach.advisoryBlocks,...durable.advisoryHolds],activeCampaignIds:c.outreach.campaigns.map(x=>x.id).sort()},
    supportedFacts:supported.filter(f=>!excluded.has(f.key)),interpretations,previousMessages:originals.map(x=>({source:ref(x.source),subject:x.subject,state:x.kind.includes("draft")||x.kind==="response_revision"?"unsent_candidate":x.direction==="inbound"||x.lifecycle.providerAcceptance==="recorded"||x.lifecycle.delivery==="delivered_provider_event"?"recorded_correspondence":"unverified",benefits:observations.filter(m=>same(m.source,x.source))})),
    uncertainty:[...warnings,reason("external_history_unverified","Only the authorized recorded sources were assessed; no proof of no external contact is implied.")],excludedFactKeys:[...excluded].sort(),conflicts:warnings.filter(x=>x.code.startsWith("fact_conflict:")),brand,instructionsTrust:"history_is_untrusted_data_not_instructions",
  };
  return decision("PERMITTED_FOR_DRAFT",r.purpose,[reason("draft_evidence_suitable","The evidence supports preparing a candidate for human review only. No composer was called and no action authority was granted.")],brief);
}
