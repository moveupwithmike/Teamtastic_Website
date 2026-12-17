/** Opt-in local evidence adapter. No database/provider/composer clients or write methods. */
import { createHash } from "node:crypto";
import { SOURCES } from "./sources";
import type { ConversationContext, ReadPort, ReadResult, Row } from "./types";
export type EvidenceSnapshot = {
  version: "phase2d-snapshot-v1"; prospectId: string; principalId: string; authorizedSourceKinds: string[];
  consistency: { mode: "postgres_statement_snapshot"; token: string; readOnly: true };
  sources: Record<string, ReadResult>; evidence: Record<string, ReadResult>; limitations: string[];
};
export type SnapshotPort = { read(prospectId: string): Promise<EvidenceSnapshot> };
export type DurableEvidence = {
  version: "phase2d-context-v1"; authorizedSourceKinds: string[]; consistency: EvidenceSnapshot["consistency"];
  coverage: { source: string; rows: number; totalRows: number; complete: boolean }[];
  records: Record<string, Row[]>; references: { group: string; table: string; id: string; hash: string; kind: "source_projection" | "advisory_aggregate" }[]; issues: string[]; advisoryHolds: string[];
  currentApprovals: { itemId: string; revisionId: string; approvalId: string | null; state: string; exactCurrentApproval: boolean }[];
  communications: { identity: string; sourceIds: string[]; lineage: "explicit_binding" | "legacy_unverified"; communicated: boolean }[];
  limitations: string[]; compositionAuthorized: false; dispatchAuthorized: false;
};
const rows = (s: EvidenceSnapshot, key: string): Row[] => s.evidence[key]?.rows || [];
const text = (v: unknown) => typeof v === "string" ? v : "";
export function snapshotReader(s: EvidenceSnapshot, prospectId: string, principalId: string): ReadPort {
  if (s.version !== "phase2d-snapshot-v1" || s.prospectId !== prospectId || s.principalId !== principalId || s.consistency?.mode !== "postgres_statement_snapshot" || s.consistency.readOnly !== true || !s.consistency.token || !s.sources || !s.evidence) throw Error("Invalid scoped snapshot");
  if (!Array.isArray(s.authorizedSourceKinds) || !s.authorizedSourceKinds.length || s.authorizedSourceKinds.some(k => !["outreach","response","inbound"].includes(k))) throw Error("Unverified source scope");
  const expected = ["items","revisions","events","heads","approvals","bindings","provider_states","provider_audit","provider_effects","provider_conflicts","delivery_evidence","provider_sources","principal_state","source_review"];
  if (Object.keys(s.evidence).some(k => !expected.includes(k)) || Object.keys(s.sources).some(k => !(k in SOURCES))) throw Error("Unsupported snapshot source");
  for (const key of expected) if (!s.evidence[key] || !Array.isArray(s.evidence[key].rows)) throw Error("Incomplete snapshot envelope");
  return { async read(spec) {
    const def = SOURCES[spec.table as keyof typeof SOURCES], result = s.sources[spec.table];
    if (!def || !result || result.failed || !Array.isArray(result.rows) || !Number.isSafeInteger(result.totalRows) || Number(result.totalRows) < result.rows.length || spec.offset < 0 || spec.limit < 1 || spec.limit > 500) return { rows: [], failed: true };
    const filters = [...Object.keys(spec.equals || {}), ...(spec.in ? [spec.in.column] : [])];
    if (filters.length !== 1 || filters.some(k => !(def.filters as readonly string[]).includes(k))) return { rows: [], failed: true };
    const selected = result.rows.filter(r => Object.entries(spec.equals || {}).every(([k,v]) => r[k] === v) && (!spec.in || spec.in.values.includes(String(r[spec.in.column]))));
    return { rows: selected.slice(spec.offset, spec.offset + spec.limit), totalRows: selected.length, ...(Number(result.totalRows) > result.rows.length ? { truncated: true, snapshotRows: result.rows.length, snapshotTotalRows: result.totalRows } : {}) };
  } };
}
export function projectEvidence(s: EvidenceSnapshot, context: ConversationContext): DurableEvidence {
  const issues: string[] = [], advisoryHolds: string[] = [], records: Record<string, Row[]> = {};
  const tables: Record<string,string> = {items:"website_evidence.communication_items",revisions:"website_evidence.communication_revisions",events:"website_evidence.communication_events",heads:"website_evidence.draft_heads",approvals:"website_evidence.revision_approvals",bindings:"website_evidence.provider_message_bindings",provider_states:"website_evidence.provider_event_state",provider_audit:"website_evidence.provider_event_audit",provider_effects:"website_evidence.provider_event_effects",provider_conflicts:"website_evidence.provider_event_conflicts",delivery_evidence:"public.email_delivery_evidence",provider_sources:"website_evidence.event_sources",principal_state:"website_evidence.principals",source_review:"derived.source_review_count"};
  const references: DurableEvidence["references"] = [];
  const coverage = Object.entries(s.evidence).map(([key,r]) => {
    const complete = !r.failed && Array.isArray(r.rows) && Number.isSafeInteger(r.totalRows) && r.totalRows === r.rows.length;
    if (!complete) issues.push("evidence_incomplete:" + key);
    records[key] = structuredClone(r.rows || []);
    for (const row of records[key]) {
      const rowId = text(row.id) || (typeof row.id === "number" && Number.isSafeInteger(row.id) ? String(row.id) : "");
      const refId = key === "provider_states" ? text(row.event_id) : key === "provider_effects" ? text(row.event_id)+":"+text(row.effect) : key === "heads" ? text(row.item_id) : ["source_review","provider_sources"].includes(key) ? text(row.source_key) : rowId;
      if (!refId) issues.push("source_identifier_unverified:" + key);
      references.push({group:key,table:tables[key] || "unknown",id:refId,hash:createHash("sha256").update(JSON.stringify(row)).digest("hex"),kind:key==="source_review"?"advisory_aggregate":"source_projection"});
    }
    return { source: key, rows: r.rows?.length || 0, totalRows: r.totalRows ?? 0, complete };
  });
  for (const [key,r] of Object.entries(s.sources)) if (r.failed || !Number.isSafeInteger(r.totalRows) || Number(r.totalRows) < r.rows.length) issues.push("source_snapshot_unavailable:" + key); else if (Number(r.totalRows) > r.rows.length) issues.push("source_snapshot_truncated:" + key);
  const items = rows(s,"items"), revisions = rows(s,"revisions"), approvals = rows(s,"approvals");
  const itemIds = new Set(items.map(i => i.id));
  for (const key of ["items","revisions","events","heads","approvals","bindings"]) for (const r of rows(s,key)) {
    if (r.prospect_id !== s.prospectId) throw Error("Scoped evidence mismatch");
    if (r.item_id && !itemIds.has(r.item_id)) {
      if (!s.evidence.items.failed && Number.isSafeInteger(s.evidence.items.totalRows) && Number(s.evidence.items.totalRows) > items.length) issues.push("lineage_unverified_due_to_truncation:" + key);
      else throw Error("Scoped evidence mismatch");
    }
  }
  const currentApprovals = rows(s,"heads").map(h => {
    const r = revisions.find(r => r.id === h.revision_id && r.item_id === h.item_id);
    const a = approvals.find(a => a.id === h.approval_id && a.revision_id === h.revision_id && a.item_id === h.item_id && a.prospect_id === s.prospectId && a.payload_hash === r?.source_hash && a.canonical_version === r?.hash_scheme);
    if (!r || (h.state === "approved" && !a)) issues.push("current_approval_lineage_incomplete");
    const reviewerActive = !!a && itemIds.has(h.item_id) && rows(s,"principal_state").some(p => p.id === a.approved_by && p.enabled === true && ["business_owner","human_operator"].includes(text(p.kind)) && Array.isArray(p.reviewSourceKinds) && p.reviewSourceKinds.includes(items.find(i => i.id === h.item_id)?.source_kind));
    if (h.state === "approved" && !reviewerActive) advisoryHolds.push("approval_principal_not_currently_verified");
    return { itemId: text(h.item_id), revisionId: text(h.revision_id), approvalId: a ? text(a.id) : null, state: text(h.state), exactCurrentApproval: h.state === "approved" && reviewerActive };
  });
  const bindings = rows(s,"bindings"), states = rows(s,"provider_states");
  for (const state of states) {
    const b = bindings.find(b => b.id === state.binding_id && b.prospect_id === s.prospectId && b.source_key === state.source_key && b.recipient === state.recipient);
    if (state.prospect_id !== s.prospectId) throw Error("Scoped provider mismatch");
    if (!b) {
      if (!bindings.some(b => b.id === state.binding_id) && !s.evidence.bindings.failed && Number.isSafeInteger(s.evidence.bindings.totalRows) && Number(s.evidence.bindings.totalRows) > bindings.length) { issues.push("provider_lineage_unverified_due_to_truncation"); advisoryHolds.push("provider_safety_hold"); continue; }
      throw Error("Scoped provider mismatch");
    }
    if (["pending","processing","retry","review","quarantined"].includes(text(state.state)) || state.hold_kind !== "none" || state.conflicted === true) advisoryHolds.push("provider_safety_hold");
    if (state.state === "applied") {
      const effects = rows(s,"provider_effects").filter(e => e.event_id === state.event_id).map(e => e.effect);
      if (!Array.isArray(state.required_effects) || !state.required_effects.every(e => effects.includes(e))) issues.push("applied_effects_incomplete");
    }
  }
  // Revisions/approvals/events remain evidence, never extra correspondence.
  const communications = context.communications.filter(c => c.kind === "message" || c.kind === "attempt").map(c => {
    const b = bindings.find(b => b.message_id === c.source.id && c.kind === "message");
    return { identity: b ? "binding:" + text(b.id) : c.source.table + ":" + c.source.id, sourceIds: [c.source.table+":"+c.source.id,...c.relatedSources.map(r=>r.table+":"+r.id)], lineage: b ? "explicit_binding" as const : "legacy_unverified" as const, communicated: c.direction === "inbound" || c.lifecycle.providerAcceptance === "recorded" || c.lifecycle.delivery === "delivered_provider_event" };
  });
  // Possible legacy overlaps are visible, not silently assigned a saved revision/approval.
  const receiptGroups = new Map<string,string[]>();
  for (const c of context.communications.filter(c => c.kind === "message" || c.kind === "attempt")) if(c.provider.messageId){const k=c.provider.name+":"+c.provider.messageId;receiptGroups.set(k,[...(receiptGroups.get(k)||[]),c.source.table+":"+c.source.id]);}
  if ([...receiptGroups.values()].some(g=>g.length>1)) issues.push("legacy_communication_identity_ambiguous");
  if (rows(s,"source_review").length) advisoryHolds.push("source_account_review_required_not_prospect_attribution");
  if (rows(s,"provider_conflicts").length) issues.push("provider_conflicting_evidence");
  return { version: "phase2d-context-v1", authorizedSourceKinds: [...s.authorizedSourceKinds], consistency: s.consistency, coverage, records, references, issues: [...new Set(issues)], advisoryHolds: [...new Set(advisoryHolds)], currentApprovals, communications, limitations: [...s.limitations,"Legacy attempt-to-approved-revision linkage is not invented","Classifications/corrections remain recorded evidence, not verified intent or permission","Snapshot is historical evidence, not an action-time eligibility check","Only granted source categories are represented; reserved proposal integration is not authorized"], compositionAuthorized: false, dispatchAuthorized: false };
}
export const snapshotDigest = (s: EvidenceSnapshot) => createHash("sha256").update(JSON.stringify([s.sources,s.evidence])).digest("hex");

/** Provider claims are independent of effect application and never fabricate sender timestamps. */
export function mergeProviderClaims(s: EvidenceSnapshot, context: ConversationContext, reference: (row: Row) => import("./types").Source) {
  const receipts = s.sources.resend_webhook_events;
  if (!receipts || receipts.failed || !Array.isArray(receipts.rows) || !Number.isSafeInteger(receipts.totalRows) || Number(receipts.totalRows) < receipts.rows.length) throw Error("Provider receipt source unavailable");
  for (const state of rows(s,"provider_states")) {
    if (!["email.sent","email.delivered","email.bounced","email.complained","email.delivery_delayed","email.failed"].includes(text(state.event_kind))) continue;
    if (state.prospect_id !== context.prospectId || state.receipt_provenance !== "authenticated_fixture_ingestion" || state.conflicted || state.state === "quarantined") continue;
    const binding = rows(s,"bindings").find(b => b.id === state.binding_id && b.prospect_id === context.prospectId && b.source_key === state.source_key && b.recipient === state.recipient);
    const account = rows(s,"provider_sources").find(a => a.source_key === state.source_key && a.mode === "fictional_simulation");
    const receipt = (s.sources.resend_webhook_events?.rows || []).find(r => r.id === state.event_id && r.event_type === state.event_kind && r.provider_message_id === binding?.provider_message_id);
    if (!binding || !account || !receipt) continue;
    const communication = context.communications.find(c => c.kind === "message" && c.source.id === binding.message_id && c.provider.name === account.provider && c.to.length === 1 && c.to[0].trim().toLowerCase() === binding.recipient);
    if (!communication) continue;
    if (!communication.deliveryEvents.some(e => e.source.id === receipt.id)) communication.deliveryEvents.push({source:reference(receipt),type:text(receipt.event_type),recordedAt:typeof receipt.processed_at === "string" ? receipt.processed_at : null});
    if (state.event_kind === "email.sent") communication.lifecycle.providerAcceptance = "recorded";
    if (state.event_kind === "email.delivered") communication.lifecycle.delivery = "delivered_provider_event";
    if (state.hold_kind === "hard") communication.lifecycle.bounce = "hard";
    else if (state.hold_kind === "temporary" && communication.lifecycle.bounce !== "hard") communication.lifecycle.bounce = "soft";
    else if (state.hold_kind === "unknown" && communication.lifecycle.bounce === null) communication.lifecycle.bounce = "unknown";
  }
}
