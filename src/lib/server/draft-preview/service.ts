import { createHash } from "node:crypto";
import { createDraftPolicy } from "../draft-policy/policy";
import type { BrandSnapshot, DraftGrant, DraftRequest, PolicyDecision, PolicyDependencies, SourceRef } from "../draft-policy/contracts";
import { buildFirstContactPreview } from "../office/first-contact-preview";

type Profile = { prospectId: string; accountId: string; principalId: string; audience: string; classification: string; source: SourceRef };
export type PreviewDependencies = PolicyDependencies & {
  readProfile(grant: Readonly<DraftGrant>): Promise<Profile>;
  /** Must resolve only within an independently authorized account. Never a global directory. */
  resolveProspect?(text: string): Promise<string | null>;
};
export type PreviewOptions = { variation?: number; requestedSubject?: string | null };
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const label = (v: unknown): v is string => typeof v === "string" && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,&'’()/\-]{0,159}$/u.test(v);
const norm = (v: string) => ` ${v.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()} `;
const refSame = (a: SourceRef, b: SourceRef) => a.table === b.table && a.id === b.id && a.hash === b.hash;
function held(purpose: string | null, code: string, explanation: string, outcome: "HOLD" | "INSUFFICIENT_EVIDENCE" = "HOLD", policy: PolicyDecision | null = null) {
  return { draftPreview:undefined, message: `Purpose: ${purpose || "unselected"}\nPolicy: ${outcome}\n${explanation}\nNo candidate generated. Not saved, sent or scheduled. No outreach is approved.`, pendingAction: null,
    drafting: { purpose, outcome, reasons: [{code, explanation}], policy, candidate: null, humanReviewRequired: true } };
}
export const unavailablePreview = (purpose = "first_contact") => held(purpose,"trusted_reader_unavailable","Verified identity-scoped history, mailbox freshness and approved brand settings are unavailable. No generic email fallback is allowed.","INSUFFICIENT_EVIDENCE");
/** Local-only preview integration. No model, mutation, approval, scheduling or provider port. */
export function createConversationAwarePreview(deps: PreviewDependencies) {
  return async (request: DraftRequest, options: PreviewOptions = {}) => {
    try { request=structuredClone(request);options=structuredClone(options); }
    catch { return held(null,"invalid_request","Use a plain explicit draft request and bounded preview options."); }
    if (!request || !["first_contact","revise_unsent"].includes(request.purpose)) return held(request?.purpose,"outside_3b","Follow-up and inbound reply composition are outside Checkpoint 3B.");
    if (!options || Object.keys(options).some(k=>!["variation","requestedSubject"].includes(k)) || !Number.isSafeInteger(options.variation ?? 0) || (options.variation ?? 0) < 0 || (options.variation ?? 0) > 1000 || (options.requestedSubject != null && (typeof options.requestedSubject !== "string" || options.requestedSubject.length > 180))) return held(request.purpose,"invalid_options","Choose a bounded approved alternative and subject.");
    try {
      let brand: BrandSnapshot | null = null, grant: DraftGrant | null = null;
      const policy = createDraftPolicy({ ...deps,
        authorize: async r => { const g = await deps.authorize(r); grant = g ? structuredClone(g) : null; return g; },
        readBrand: async g => { const b = await deps.readBrand(g); brand = structuredClone(b); return b; },
      });
      const initial = await policy(request);
      if (initial.outcome !== "PERMITTED_FOR_DRAFT" || !initial.brief) return held(request.purpose,"policy_not_permitted",initial.reasons.map(r=>r.explanation).join(" "), initial.outcome === "HOLD" ? "HOLD" : "INSUFFICIENT_EVIDENCE",initial);
      const brief = initial.brief;
      const authorized = grant as DraftGrant | null;
      const snapshot = brand as BrandSnapshot | null;
      if (!authorized || !snapshot) return unavailablePreview(request.purpose);
      const profile = await deps.readProfile(structuredClone(authorized));
      const identitySource = brief.supportedFacts.find(f=>f.key === "prospect_name")?.source;
      if (profile.prospectId !== authorized.prospectId || profile.accountId !== authorized.accountId || profile.principalId !== authorized.principalId || profile.audience !== "corporate" || !["research_seed","production"].includes(profile.classification) || !identitySource || !refSame(profile.source,identitySource)) return held(request.purpose,"profile_scope_or_eligibility","This contact is unavailable or cannot be verified as an eligible corporate prospect in this account.");
      if (brief.brand.wordingFamily !== "first_contact" || (brief.revision && brief.revision.category !== "first_contact")) return held(request.purpose,"revision_family_outside_3b","Only an existing first-contact draft can be revised here. Follow-up and reply composers remain excluded.");
      const name = brief.identity.name, companyName = brief.identity.companyName;
      if (!label(name) || (companyName !== null && !label(companyName))) return held(request.purpose,"unsafe_identity","Saved identity or company wording cannot safely enter an introduction.");
      const supportedRole = brief.supportedFacts.find(f=>f.key === "role")?.value;
      const jobTitle = label(supportedRole) ? supportedRole : null;
      const entries = snapshot.entries.filter(e=>e.enabled && e.approved_at && e.approved_by && e.tags.includes("brand:teamtastic"));
      const pick = (kind: string) => entries.filter(e=>e.kind === kind);
      const voice = { signatures:pick("signature"),openers:pick("opener"),phrases:pick("phrase"),avoid:pick("avoid"),rules:pick("rule"),facts:pick("fact"),needs_evidence:pick("needs_evidence") };
      const guideline = voice.rules.find(e=>e.tags.includes("role:channel-guideline") && e.tags.includes("channel:email"));
      const limit = Number(guideline?.tags.find(t=>t.startsWith("max-length:"))?.slice(11));
      if (!voice.avoid.length || !voice.needs_evidence.length || !guideline || !Number.isFinite(limit) || limit < 1 || !voice.phrases.some(e=>e.tags.includes("role:positioning"))) return held(request.purpose,"brand_incomplete","Approved email-preview brand settings are incomplete or unavailable.");
      const identityVariant = Number.parseInt(request.prospectId.slice(-8),16);
      // The unchanged JS renderer accepts strings, but its null defaults infer
      // null-only parameters under strict TS. State its existing tested input
      // boundary here; do not change the live renderer or weaken project checks.
      const renderApproved = buildFirstContactPreview as unknown as (input: {
        voice: typeof voice; companyName: string | null; jobTitle: string | null;
        prospectId: string; variation: number; identityVariant: number;
        requestedSubject: string | null;
      }) => ReturnType<typeof buildFirstContactPreview>;
      const render = (variation: number, requestedSubject: string | null = options.requestedSubject ?? null) => renderApproved({voice,companyName,jobTitle,prospectId:request.prospectId,variation,identityVariant,requestedSubject});
      const body = (d: ReturnType<typeof render>) => `Hi ${name.split(/\s+/)[0]},\n\n${d.caption}`;
      let variation = options.variation ?? 0;
      if (brief.revision) {
        const original = brief.revision.originalPayload;
        // Do not erase custom promises, facts or commitments by silently replacing them.
        // Local 3B supports exact current approved-library alternatives only.
        let matched = -1;
        for (let i=0;i<20;i++) { const d=render(i,typeof original.subject === "string" ? original.subject : ""); if (d.ok && body(d) === original.text) { matched=i; break; } }
        if (matched < 0 || original.html) return held(request.purpose,"custom_original_requires_review","The exact original contains custom, legacy or HTML wording outside the current approved V2 library. Preserve its wording and commitments; manual review is required before proposing a revision.");
        variation = matched + Math.max(1,variation);
        if (!options.requestedSubject && typeof original.subject === "string") options = {...options,requestedSubject:original.subject};
      }
      const draft = render(variation);
      if (!draft.ok) return held(request.purpose,"wording_unavailable","Approved first-contact V2 wording or subject is unavailable or failed brand checks.");
      const text = body(draft), all = norm(`${draft.subject}\n${text}`);
      if (voice.avoid.some(e=>all.includes(norm(e.body))) || text.length + draft.subject.length > Math.min(3000,limit) || !text.endsWith(brief.brand.signature)) return held(request.purpose,"whole_email_brand_check","This preview failed its brand checks. Review saved identity and approved wording.");
      if (brief.revision && text === brief.revision.originalPayload.text && draft.subject === brief.revision.originalPayload.subject) return held(request.purpose,"unchanged_revision","Choose a different approved alternative; no new candidate was generated.");
      const final = await policy(request);
      if (final.outcome !== "PERMITTED_FOR_DRAFT" || digest(initial) !== digest(final) || digest(authorized) !== digest(grant)) return held(request.purpose,"evidence_changed","Context or authorization changed during preview. Refresh and review again.");
      // A revoked or changed grant must not be reused for another profile read.
      const finalProfile = await deps.readProfile(structuredClone(authorized));
      if (digest(profile) !== digest(finalProfile)) return held(request.purpose,"evidence_changed","Profile evidence changed during preview. Refresh and review again.");
      const candidate = { subject:draft.subject, body:text, hash:digest({subject:draft.subject,body:text}), persisted:false, approved:false, freshExactApprovalRequired:true,
        original:brief.revision ? {itemId:brief.revision.itemId,revisionId:brief.revision.revisionId,payload:brief.revision.originalPayload,unchanged:true} : null };
      const facts = {full_name:name,company_name:companyName,job_title:jobTitle};
      const sources = brief.supportedFacts.filter(f=>["prospect_name","prospect_email","company_name","role"].includes(f.key));
      return { message:`${brief.revision ? `Exact saved original (unchanged), revision ${brief.revision.revisionId}:\nSubject: ${brief.revision.originalPayload.subject}\n\n${brief.revision.originalPayload.text}\n\nSeparate candidate below:\n` : ""}Purpose: ${request.purpose}\nPolicy: PERMITTED FOR DRAFT — human review only. Not saved, sent or scheduled; no outreach is approved.\n\n---\nSubject: ${draft.subject}\n\n${text}\n---\n\nVerified saved personalization: ${name}${companyName ? `; ${companyName}` : "; no company recorded"}${jobTitle ? `; ${jobTitle}` : ""}. No company culture, workforce, needs or buying interest has been inferred.\nSources: ${sources.map(f=>`${f.key}: ${f.source?.table}/${f.source?.id} [${f.source?.hash}]`).join("; ")}\nHistory: ${brief.context.historyState}; external contact is not verified.\nInterpretations are not used as facts.\nLimitations: ${brief.uncertainty.map(r=>r.explanation).join(" ") || "Only retrieved, verified account-scoped history is covered."}\n${brief.revision ? "Separate revision candidate; original and historical approval unchanged. Material changes require fresh exact approval in the separate workflow." : "Human review and fresh exact approval remain separate from preview."}`,
        pendingAction:null, draftPreview:{subject:draft.subject,body:text,subject_assignment:draft.subject_assignment,prospect_id:request.prospectId,company_id:brief.identity.companyId,voice_sources:draft.voice_sources,facts,source:"Verified identity-scoped context and centrally approved V2 library",human_review_required:true},
        drafting:{purpose:request.purpose,outcome:initial.outcome,policy:initial,reasons:[],candidate,supportedFacts:sources,interpretations:brief.interpretations,limitations:brief.uncertainty,humanReviewRequired:true} };
    } catch { return unavailablePreview(request.purpose); }
  };
}
