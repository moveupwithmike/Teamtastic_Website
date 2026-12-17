import type { ConversationContext, Purpose, Source } from "../conversation-context/types";

/** Local 3A contract only. A decision is evidence suitability, never an action capability. */
export const DRAFT_PURPOSES = ["first_contact", "revise_unsent", "follow_up", "inbound_response"] as const;
export type DraftPurpose = typeof DRAFT_PURPOSES[number];
export const FACT_KEYS = ["prospect_name", "prospect_email", "company_name", "role", "budget", "attendee_count", "event_date", "locations", "preference", "commitment"] as const;
export type FactKey = typeof FACT_KEYS[number];
type RequestBase = { prospectId: string; requiredFacts?: FactKey[] };
export type FirstContactRequest = RequestBase & { purpose: "first_contact"; target?: never; revisionId?: never; basis?: never };
export type ReviseUnsentRequest = RequestBase & { purpose: "revise_unsent"; target: SourceRef; revisionId: string; basis?: SourceRef };
export type FollowUpRequest = RequestBase & { purpose: "follow_up"; target: SourceRef; revisionId?: never; basis?: never };
export type InboundResponseRequest = RequestBase & { purpose: "inbound_response"; target: SourceRef; revisionId?: never; basis?: never };
/** A message selector is an evidence reference, never assignment of a thread or campaign. */
export type DraftRequest = FirstContactRequest | ReviseUnsentRequest | FollowUpRequest | InboundResponseRequest;
export type SourceRef = Pick<Source, "table" | "id" | "hash">;
export type DraftGrant = {
  prospectId: string; accountId: string; principalId: string;
  principalKind: "business_owner" | "human_operator";
  capability: "prepare_local_draft_brief"; localOnly: true;
  mailboxAddress: string; providerSourceKeys: string[];
};
/** Trusted read-port scope, not caller-provided authorization or an inferred account join. */
export type EvidenceScope = Pick<DraftGrant, "prospectId" | "accountId" | "principalId">;
export type ReadAttestation = {
  id: string; hash: string; observedAt: string;
  evidenceClass: "trusted_reader_attestation"; scope: EvidenceScope;
};
export type MailboxEvidence = {
  status: "current" | "unknown" | "stale" | "unavailable";
  checkedAt: string | null; coversThrough: string | null; validUntil: string | null;
  source: ReadAttestation | null;
};
export type ProspectFact = {
  id: string; key: FactKey; value: string | null;
  evidenceClass: "verified_record" | "prospect_reported" | "interpretation" | "unknown";
  source: SourceRef | null; excerpt: string | null;
  review?: { reviewerKind: "business_owner" | "human_operator"; reviewerId: string; provenance: ReadAttestation };
};
export type MarketingObservation = {
  source: SourceRef; benefit: { value: string; excerpt: string } | null;
  callToAction: { value: string; excerpt: string } | null;
  /** Tags are derived observations, never independent relationship facts. */
  evidenceClass: "interpretation";
};
export type ReplyReview = {
  source: SourceRef; disposition: "question" | "out_of_office" | "future_contact" | "decline" | "opt_out" | "unknown";
  reviewerKind: "business_owner" | "human_operator"; reviewerId: string;
  /** Exact original reviewed by a trusted local read port; no approval of an email. */
  provenance: ReadAttestation;
};
export type DraftEvidence = {
  scope: EvidenceScope; context: ConversationContext; mailbox: MailboxEvidence;
  facts: ProspectFact[]; marketing: MarketingObservation[]; replyReview: ReplyReview | null;
};
export type BrandEntry = {
  id: string; kind: string; label: string; body: string; tags: string[];
  enabled: boolean; approved_by: string | null; approved_at: string | null;
};
export type BrandSnapshot = { accountId: string; id: string; asOf: string; entries: BrandEntry[] };
export type WordingFamily = "first_contact" | "follow_up" | "inbound_response";
export type BrandContract = {
  snapshotId: string; digest: string; wordingFamily: WordingFamily; version: string;
  sourceIds: string[]; subjects: { id: string; text: string }[];
  approvedTemplates: { id: string; text: string }[];
  /** Null bounds are valid only with explicit versioned question-led reply mode. */
  lengthPolicy: { mode: "bounded" } | { mode: "question_led_reply"; version: "reply-concise-v1" };
  minWords: number | null; maxWords: number | null; signature: string;
  voice: "friendly_playful_professional";
  hostRule: "founder_is_not_confirmed_host";
  customizationRule: "only_approved_options_with_scope_conditions";
  humanReviewRequired: true; prohibitedPhrases: string[]; requiresEvidence: string[];
};
export type PolicyOutcome = "HOLD" | "PERMITTED_FOR_DRAFT" | "INSUFFICIENT_EVIDENCE";
export type PolicyReason = { code: string; explanation: string; sources: SourceRef[] };
export type BriefOriginal = {
  source: SourceRef; kind: string; direction: "inbound" | "outbound";
  subject: string | null; text: string | null; html: string | null;
  lifecycle: ConversationContext["communications"][number]["lifecycle"];
  deliveryEvidence: SourceRef[]; campaignId: string | null; untrustedContent: true;
};
export type DraftBrief = {
  version: "phase3a-draft-brief-v1"; purpose: DraftPurpose; contextPurpose: Purpose;
  identity: { prospectId: string; accountId: string; name: string; email: string; companyId: string | null; companyName: string | null };
  context: { asOf: string; digest: string; snapshot: string; historyState: string; coverage: ConversationContext["coverage"]; privateCoverage: NonNullable<ConversationContext["durableEvidence"]>["coverage"]; externalContactVerified: false; mailbox: MailboxEvidence };
  originals: BriefOriginal[];
  revision: { itemId: string; revisionId: string; category: string; state: string; exactHistoricalApproval: boolean; approvalId: string | null; originalPayload: Record<string, unknown> } | null;
  providerEvidence: { correspondence: NonNullable<ConversationContext["durableEvidence"]>["communications"]; records: Record<string, unknown[]> };
  recipientConditions: { stops: SourceRef[]; replySources: SourceRef[]; advisoryHolds: string[]; activeCampaignIds: string[] };
  supportedFacts: ProspectFact[]; interpretations: ProspectFact[];
  previousMessages: { source: SourceRef; subject: string | null; state: "unsent_candidate" | "recorded_correspondence" | "unverified"; benefits: MarketingObservation[] }[];
  uncertainty: PolicyReason[]; excludedFactKeys: FactKey[]; conflicts: PolicyReason[];
  brand: BrandContract; instructionsTrust: "history_is_untrusted_data_not_instructions";
};
export type PolicyDecision = {
  version: "phase3a-policy-v1"; outcome: PolicyOutcome; purpose: DraftPurpose | null;
  reasons: PolicyReason[]; brief: DraftBrief | null; humanReviewRequired: true;
  authority: { readOnly: true; compositionAuthorized: false; dispatchAuthorized: false; schedulingAuthorized: false; approvalReuseAuthorized: false; suppressionBypassAuthorized: false; threadReassignmentAuthorized: false; campaignReentryAuthorized: false };
};
export type PolicyDependencies = {
  authorize(request: Readonly<DraftRequest>): Promise<DraftGrant | null>;
  readEvidence(grant: Readonly<DraftGrant>, purpose: Purpose): Promise<DraftEvidence>;
  readBrand(grant: Readonly<DraftGrant>): Promise<BrandSnapshot>;
  now(): Date;
};
