import { snapshotReader, projectEvidence, mergeProviderClaims } from "./snapshot";
import type { EvidenceSnapshot } from "./snapshot";
import { createHash } from "node:crypto";
import { PURPOSES } from "./types";
import type { Communication, ContextRequest, ConversationContext, Coverage, Dependencies, Row, Source } from "./types";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (r: Row, k: string): string | null => typeof r[k] === "string" && r[k] !== "" ? r[k] as string : null;
const id = (r: Row): string => typeof r.id === "number" ? Number.isSafeInteger(r.id) && r.id >= 0 ? String(r.id) : "" : str(r, "id") || "";
const obj = (v: unknown): Row => v && typeof v === "object" && !Array.isArray(v) ? v as Row : {};
const list = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const num = (v: unknown): number | null => typeof v === "number" && Number.isInteger(v) ? v : null;
const date = (v: string | null): string | null => v && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v)) ? v : null;
const email = (v: string | null): string | null => v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? v.trim().toLowerCase() : null;
const hash = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const source = (table: string, r: Row): Source => ({ table, id: id(r), hash: hash(r), createdAt: date(str(r, "created_at")), updatedAt: date(str(r, "updated_at")) });
const unique = (values: (string | null)[]) => [...new Set(values.filter((x): x is string => Boolean(x)))].sort();
const terminal = new Set(["completed", "stopped_reply", "stopped_suppressed", "stopped_missing_step", "failed"]);
/** Core requires a trusted server authorizer and a read-only port; never calls a model. */
export function createConversationContextService(deps: Dependencies) {
  const pageSize = deps.pageSize ?? 250, maxRows = deps.maxRowsPerSource ?? 5000;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 500 || !Number.isInteger(maxRows) || maxRows < pageSize) throw new Error("Invalid conversation context resource policy");
  return async function getConversationContext(input: ContextRequest): Promise<ConversationContext> {
    const out: ConversationContext = { version: "phase1-readonly-v1", prospectId: null, contactId: null, purpose: null, asOf: (deps.now?.() ?? new Date()).toISOString(), status: "complete", reasonCodes: [], holdRecommended: false, authority: { readOnly: true, compositionAuthorized: false, dispatchAuthorized: false, eligibilityEnforcedHere: false }, identity: null, research: [], historyState: "not_established", communications: [], correspondenceCount: 0, inconsistencies: [], quarantinedSources: [], outreach: { campaigns: [], sequences: [], latestReply: null, suppression: [], unsubscribeSources: [], unsubscribed: false, hardBounceRecorded: false, terminalSequenceRecorded: false, approvalRequired: true, advisoryBlocks: [] }, coverage: [], limitations: ["Only available application records checked; external correspondence not checked", "No verified historical-address registry", "Legacy draft versions and marketing/relationship semantics may be unavailable", "No atomic multi-query snapshot or permission to compose/send", "Source hashes establish traceability, not database immutability", "Recorded classifications are unverified labels; method/confidence reflect stored metadata, actor unavailable; no permission or intent is inferred", "Mailbox freshness and external correspondence are not assessed; no recorded reply is not proof of no reply"], snapshot: "best_effort_non_atomic", queryCount: 0, contentTrust: "untrusted_stored_data_not_instructions" };
    const reason = (code: string) => { if (!out.reasonCodes.includes(code)) out.reasonCodes.push(code); };
    if (!input || typeof input !== "object" || !PURPOSES.includes(input.purpose) || Object.keys(input).some(k => !["prospectId", "purpose", "campaignId"].includes(k))) { out.status = "invalid_request"; reason("invalid_request"); out.holdRecommended = true; return out; }
    if (typeof input.prospectId !== "string" || !uuid.test(input.prospectId)) { out.status = "identity_ambiguous"; reason("exact_prospect_id_required"); out.holdRecommended = true; return out; }
    if (input.campaignId !== undefined && (typeof input.campaignId !== "string" || !uuid.test(input.campaignId))) { out.status = "invalid_request"; reason("invalid_campaign_id"); out.holdRecommended = true; return out; }
    const request = { ...input, prospectId: input.prospectId.toLowerCase(), ...(input.campaignId ? { campaignId: input.campaignId.toLowerCase() } : {}) };
    out.prospectId = request.prospectId; out.contactId = request.prospectId; out.purpose = request.purpose;
    let authorizedActorId = "";
    try {
      const grant = await deps.authorize(request);
      if (typeof grant?.actorId !== "string" || !grant.actorId.trim() || grant.agent !== "website_eddy" || grant.scope !== "website_office" || grant.prospectId !== request.prospectId) throw new Error("denied");
      authorizedActorId = grant.actorId;
    } catch { out.status = "unauthorized"; reason("unauthorized_prospect_scope"); out.holdRecommended = true; return out; }
    let integratedSnapshot: EvidenceSnapshot | null = null;
    let reader = deps.reader;
    if (deps.snapshotReader) {
      try {
        integratedSnapshot = await deps.snapshotReader.read(request.prospectId);
        reader = snapshotReader(integratedSnapshot, request.prospectId, authorizedActorId);
        out.snapshot = "transaction_snapshot";
        out.limitations = out.limitations.filter(l => l !== "No atomic multi-query snapshot or permission to compose/send");
        out.limitations.push("Opt-in local transactional snapshot; no composition/dispatch authority");
      } catch { out.status = "unavailable"; reason("integrated_snapshot_unavailable"); out.holdRecommended = true; return out; }
    }
    const coverage = new Map<string, Coverage>();
    async function read(table: string, filter: { equals?: Record<string, string>; in?: { column: string; values: string[] } }): Promise<Row[]> {
      const entry = coverage.get(table) ?? { table, read: "ok", rows: 0, queries: 0 }; coverage.set(table, entry);
      const rows: Row[] = [];
      if (entry.rows >= maxRows) { entry.read = "limited"; reason("source_limit:" + table); return rows; }
      let expectedCount: number | null = null;
      while (true) {
        let result;
        try { entry.queries++; out.queryCount++; result = await reader.read({ table, ...filter, offset: rows.length, limit: Math.min(pageSize, maxRows - entry.rows - rows.length + 1) }); }
        catch { result = { rows: [], failed: true }; }
        if (result.failed || !Array.isArray(result.rows) || result.rows.length > pageSize) { entry.read = "failed"; reason("source_unavailable:" + table); break; }
        if (result.rows.some(r => !r || typeof r !== "object" || !id(r))) { entry.read = "failed"; reason("source_malformed:" + table); break; }
        if (!Number.isSafeInteger(result.totalRows) || Number(result.totalRows) < rows.length + result.rows.length) { entry.read = "failed"; reason("source_count_unavailable:" + table); break; }
        if (expectedCount !== null && expectedCount !== result.totalRows) { entry.read = "limited"; reason("source_changed_during_read:" + table); }
        expectedCount = Number(result.totalRows);
        if (result.truncated) { entry.read = "limited"; entry.snapshotRows = result.snapshotRows; entry.snapshotTotalRows = result.snapshotTotalRows; reason("source_snapshot_truncated:" + table); }
        rows.push(...result.rows);
        if (rows.length + entry.rows > maxRows) { rows.length = maxRows - entry.rows; entry.read = "limited"; reason("source_limit:" + table); break; }
        if (rows.length >= expectedCount) break;
        if (result.rows.length < pageSize) { entry.read = "limited"; reason("source_page_incomplete:" + table); break; }
      }
      entry.rows += rows.length; return rows;
    }
    async function batch(table: string, column: string, ids: string[]) { const rows: Row[] = []; for (let i = 0; i < ids.length; i += 100) rows.push(...await read(table, { in: { column, values: ids.slice(i, i + 100) } })); return rows; }
    const people = await read("prospects", { equals: { id: request.prospectId } });
    if (coverage.get("prospects")?.read === "failed") out.status = "unavailable";
    else if (people.length !== 1) { out.status = people.length ? "identity_ambiguous" : "missing"; reason(people.length ? "identity_ambiguous" : "prospect_missing"); }
    if (out.status !== "complete") { out.coverage = [...coverage.values()]; out.holdRecommended = true; return out; }
    const person = people[0];
    if (id(person) !== request.prospectId) { out.status = "conflicting"; reason("source_scope_mismatch"); out.coverage = [...coverage.values()]; out.holdRecommended = true; return out; }
    const address = email(str(person, "email"));
    if (!address || !str(person, "full_name")) reason("identity_incomplete");
    const tables = ["messages", "outreach_drafts", "sales_response_drafts", "proposals", "marketing_email_attempts", "sequence_enrollments", "leads"];
    const results = await Promise.all(tables.map(table => read(table, { equals: { prospect_id: request.prospectId } })));
    const own: Record<string, Row[]> = {};
    tables.forEach((table, i) => { own[table] = results[i].filter(r => { if (str(r, "prospect_id") !== request.prospectId) { reason("source_scope_mismatch"); return false; } return true; }); });
    const companyId = str(person, "company_id");
    const [companies, signals] = companyId && uuid.test(companyId) ? await Promise.all([read("companies", { equals: { id: companyId } }), read("signals", { equals: { company_id: companyId } })]) : [[], []];
    if (companyId && (companies.length !== 1 || id(companies[0]) !== companyId)) reason("company_link_unverified");
    out.identity = { name: str(person, "full_name"), email: address, companyId, companyName: companies.length === 1 && id(companies[0]) === companyId ? str(companies[0], "name") : null, role: str(person, "job_title"), status: str(person, "status"), emailVerification: obj(person.metadata).email_status === "verified" ? "recorded_verified" : "unknown", source: source("prospects", person), companySource: companies.length === 1 && id(companies[0]) === companyId ? source("companies", companies[0]) : null, historicalAddressesObserved: [] };
    out.research = signals.filter(r => { if (str(r, "company_id") !== companyId) { reason("source_scope_mismatch"); return false; } return true; }).map(r => ({ source: source("signals", r), evidence: str(r, "evidence"), observedAt: date(str(r, "observed_at")), expiresAt: date(str(r, "expires_at")), type: str(r, "signal_type") }));
    const enrollmentMap = new Map(own.sequence_enrollments.map(r => [id(r), r]));
    const responseMap = new Map(own.sales_response_drafts.map(r => [id(r), r]));
    const campaignIds = unique([...own.outreach_drafts.map(r => str(r, "campaign_id")), typeof obj(person.metadata).campaign_id === "string" ? String(obj(person.metadata).campaign_id) : null]);
    if (request.campaignId && !campaignIds.includes(request.campaignId)) reason("campaign_membership_unverified");
    const campaignForEnrollment = new Map<string, string>();
    for (const enrollment of own.sequence_enrollments) {
      const campaigns = unique(own.outreach_drafts.filter(d => str(d, "sequence_enrollment_id") === id(enrollment)).map(d => str(d, "campaign_id")));
      if (campaigns.length === 1) campaignForEnrollment.set(id(enrollment), campaigns[0]);
      if (campaigns.length > 1) reason("conflicting_campaign_links");
    }
    const sequenceIds = unique(own.sequence_enrollments.map(r => str(r, "sequence_id")));
    const [campaigns, sequences, revisions] = await Promise.all([batch("eddie_campaigns", "id", campaignIds), batch("sequences", "id", sequenceIds), batch("sales_response_revisions", "response_id", [...responseMap.keys()])]);
    const sequenceMap = new Map(sequences.filter(r => { if (!sequenceIds.includes(id(r))) { reason("source_scope_mismatch"); return false; } return true; }).map(r => [id(r), r]));
    out.outreach.campaigns = campaigns.filter(r => { if (!campaignIds.includes(id(r))) { reason("source_scope_mismatch"); return false; } return true; }).map(r => ({ id: id(r), name: str(r, "name"), status: str(r, "research_status"), approvedAt: date(str(r, "approved_at")) }));
    if (out.outreach.campaigns.length !== campaignIds.length || sequenceMap.size !== sequenceIds.length) reason("referenced_history_missing");
    out.outreach.sequences = own.sequence_enrollments.map(r => { const seq = sequenceMap.get(str(r, "sequence_id") || ""); return { source: source("sequence_enrollments", r), sequenceId: str(r, "sequence_id"), campaignId: campaignForEnrollment.get(id(r)) || null, currentStep: num(r.current_step), status: str(r, "status"), nextActionAt: date(str(r, "next_action_at")), stoppedReason: str(r, "stopped_reason"), approvalRequired: seq && typeof seq.requires_approval === "boolean" ? seq.requires_approval : null }; });
    const convert = (table: string, r: Row, kind: Communication["kind"], parent?: Row): Communication => {
      const payload = kind === "attempt" ? obj(r.message) : r;
      const inbound = kind === "message" && r.direction === "inbound";
      const status = str(r, "status") || str(r, "revision_type");
      const receipt = str(r, "provider_message_id");
      const accepted = Boolean(receipt && (kind === "attempt" ? ["accepted", "recorded"].includes(status || "") && date(str(r, "accepted_at")) : ["sent", "delivered", "bounced", "complained", "reconcile_required"].includes(status || "") && date(str(r, "sent_at"))));
      const matchedDrafts = kind === "message" && receipt ? own.outreach_drafts.filter(d => str(d, "provider_message_id") === receipt) : [];
      if (matchedDrafts.length > 1) reason("conflicting_receipt_links");
      const relatedDraft = matchedDrafts.length === 1 ? matchedDrafts[0] : null;
      const enrollmentId = str(r, "sequence_enrollment_id") || (parent ? str(parent, "sequence_enrollment_id") : null) || (relatedDraft ? str(relatedDraft, "sequence_enrollment_id") : null);
      if (enrollmentId && !enrollmentMap.has(enrollmentId)) reason("referenced_history_missing");
      const created = date(str(r, "created_at")), sent = date(str(r, "sent_at")), received = date(str(r, "received_at")), acceptedAt = date(str(r, "accepted_at"));
      const effectiveAt = (inbound ? received : kind === "attempt" ? acceptedAt : kind === "message" ? sent : null) || created;
      if (!effectiveAt) reason("timestamp_unavailable");
      const bodyText = str(payload, kind === "attempt" ? "text" : "body_text"), bodyHtml = str(payload, kind === "attempt" ? "html" : "body_html");
      if (!bodyText && !bodyHtml) reason("body_unavailable");
      if (kind === "message" && (!['inbound','outbound'].includes(String(r.direction)) || !str(r, "message_type"))) reason("message_identity_incomplete");
      if (kind === "message" && ["sent", "delivered", "bounced", "complained"].includes(status || "") && !accepted) reason("sent_receipt_unverified");
      const to = kind === "message" ? list(r.to_addresses) : kind === "attempt" ? typeof payload.to === "string" ? [payload.to] : list(payload.to) : str(r, "recipient_email") ? [String(r.recipient_email)] : parent && str(parent, "recipient_email") ? [String(parent.recipient_email)] : [];
      return { source: source(table, r), relatedSources: parent ? [source("sales_response_drafts", parent)] : relatedDraft ? [source("outreach_drafts", relatedDraft)] : [], prospectId: request.prospectId, kind, direction: inbound ? "inbound" : "outbound", channel: str(r, "channel") || "email", messageType: str(r, "message_type") || (kind === "attempt" ? str(r, "kind") : null), subject: str(payload, "subject"), body: { text: bodyText, html: bodyHtml, availability: bodyText || bodyHtml ? "available" : "missing" }, from: str(payload, kind === "attempt" ? "from" : "from_address"), to, campaignId: str(r, "campaign_id") || (parent ? str(parent, "campaign_id") : null) || (relatedDraft ? str(relatedDraft, "campaign_id") : null) || (enrollmentId ? campaignForEnrollment.get(enrollmentId) || null : null), enrollmentId, sequenceId: enrollmentId ? str(enrollmentMap.get(enrollmentId) || {}, "sequence_id") : null, step: num(r.sequence_step) ?? (relatedDraft ? num(relatedDraft.sequence_step) : null), timestamps: { createdAt: created, sentAt: sent, receivedAt: received, effectiveAt, orderingBasis: effectiveAt === received && inbound ? "received_at" : effectiveAt === acceptedAt && kind === "attempt" ? "accepted_at" : effectiveAt === sent && kind === "message" ? "sent_at" : "created_at" }, provider: { name: str(r, "provider") || (kind === "attempt" && receipt ? "resend" : null), messageId: receipt, rfcMessageId: str(r, "header_message_id"), threadId: str(r, "provider_thread_id"), inReplyTo: str(r, "in_reply_to"), references: list(r.reference_headers) }, recordedStatus: status, classification: str(r, "classification"), classificationProvenance: { kind: "recorded_label", intentVerified: false, source: str(r, "classification") ? source(table, r) : null, method: str(r, "classification_method"), actor: null, confidence: typeof r.classification_confidence === "number" && Number.isFinite(r.classification_confidence) && r.classification_confidence >= 0 && r.classification_confidence <= 1 ? r.classification_confidence : null, availability: str(r, "classification_method") || typeof r.classification_confidence === "number" && Number.isFinite(r.classification_confidence) && r.classification_confidence >= 0 && r.classification_confidence <= 1 ? "recorded" : "unavailable" }, lifecycle: { composition: kind === "message" || kind === "attempt" ? "correspondence_record" : status || "unknown", approval: { at: date(str(r, "approved_at")), by: str(r, "approved_by") }, scheduledAt: null, dispatchedAt: null, providerAcceptance: accepted ? "recorded" : ["pending", "uncertain", "sending"].includes(status || "") ? "uncertain" : "not_recorded", acceptedAt: accepted ? acceptedAt || sent : null, delivery: status === "delivered" ? "recorded_status_unverified" : "not_verified", failed: ["failed", "send_failed"].includes(status || ""), cancelled: status === "cancelled", bounce: status === "bounced" ? "unknown" : null }, deliveryEvents: [], untrustedContent: true };
    };
    for (const [table, kind] of [["messages", "message"], ["outreach_drafts", "outreach_draft"], ["sales_response_drafts", "response_draft"], ["proposals", "proposal"], ["marketing_email_attempts", "attempt"]] as const) for (const row of own[table]) {
      if (table === "marketing_email_attempts") {
        const parentRows = row.kind === "prospecting" ? own.outreach_drafts : row.kind === "nurture" ? own.leads : [];
        const payload = obj(row.message), recipients = typeof payload.to === "string" ? [payload.to] : list(payload.to);
        if (!parentRows.some(p => id(p) === str(row, "source_id"))) { reason("referenced_history_missing"); out.quarantinedSources.push(source(table, row)); continue; }
        if (!address || !recipients.some(r => email(r) === address)) { reason("recipient_identity_conflict"); out.quarantinedSources.push(source(table, row)); continue; }
      }
      if (["sales_response_drafts", "proposals"].includes(table) && str(row, "recipient_email") && email(str(row, "recipient_email")) !== address) {
        reason("recipient_identity_conflict"); out.quarantinedSources.push(source(table, row)); continue;
      }
      if (table === "messages" && row.message_type === "internal_notification") { out.limitations.push("Internal notification excluded from recipient correspondence: " + id(row)); continue; }
      out.communications.push(convert(table, row, kind));
    }
    for (const row of revisions) { const parent = responseMap.get(str(row, "response_id") || ""); if (parent && out.quarantinedSources.some(s => s.table === "sales_response_drafts" && s.id === id(parent))) { out.quarantinedSources.push(source("sales_response_revisions", row)); continue; } if (!parent) { reason("source_scope_mismatch"); continue; } out.communications.push(convert("sales_response_revisions", row, "response_revision", parent)); }
    const addresses = unique([address, ...out.communications.filter(c => c.kind === "message" && c.direction === "outbound").flatMap(c => c.to.map(email))]);
    out.identity.historicalAddressesObserved = addresses.filter(a => a !== address);
    if (out.identity.historicalAddressesObserved.length) out.limitations.push("Other recipient addresses observed on explicit prospect links may be co-recipients, not verified aliases; not used for suppression lookup or identity merging");
    if (!address) reason("suppression_identity_unavailable");
    const suppressionAddresses = address ? [address] : [];
    const suppressions = await batch("suppression_list", "email_normalized", suppressionAddresses);
    out.outreach.suppression = suppressions.filter(r => { if (!suppressionAddresses.includes(email(str(r, "email_normalized")) || "")) { reason("source_scope_mismatch"); return false; } return true; }).map(r => ({ source: source("suppression_list", r), reason: str(r, "reason") }));
    const receipts = unique([...out.communications.filter(c => c.lifecycle.providerAcceptance === "recorded" && c.provider.name === "resend").map(c => c.provider.messageId), ...(integratedSnapshot?.evidence.bindings.rows || []).filter(b => b && b.prospect_id === request.prospectId).map(b => typeof b.provider_message_id === "string" ? b.provider_message_id : null)]);
    const events = await batch("resend_webhook_events", "provider_message_id", receipts);
    if (!integratedSnapshot) for (const event of events) {
      const receipt = str(event, "provider_message_id"); if (!receipt || !receipts.includes(receipt)) { reason("source_scope_mismatch"); continue; }
      for (const c of out.communications.filter(c => c.provider.name === "resend" && c.provider.messageId === receipt)) {
        c.deliveryEvents.push({ source: source("resend_webhook_events", event), type: str(event, "event_type"), recordedAt: date(str(event, "processed_at")) });
        if (event.event_type === "email.delivered") c.lifecycle.delivery = "delivered_provider_event";
        if (event.event_type === "email.bounced") { const raw = obj(event.raw_payload), data = obj(raw.data), type = (str(data, "bounce_type") || str(obj(data.bounce), "type") || "").toLowerCase(); c.lifecycle.bounce = type === "hard" ? "hard" : ["soft", "transient"].includes(type) ? "soft" : "unknown"; }
      }
    }
    if (integratedSnapshot) {
      try { mergeProviderClaims(integratedSnapshot, out, row => source("resend_webhook_events", row)); }
      catch { out.communications = []; out.correspondenceCount = 0; out.status = "unavailable"; out.historyState = "not_established"; reason("integrated_evidence_invalid"); out.holdRecommended = true; return out; }
    }
    const receiptBodies = new Map<string, string>();
    for (const c of out.communications.filter(c => c.lifecycle.providerAcceptance === "recorded" && c.provider.messageId)) {
      const key = `${c.provider.name}:${c.provider.messageId}`, body = hash([c.subject, c.body.text, c.body.html, c.direction, c.from, [...c.to].sort()]);
      if (receiptBodies.has(key) && receiptBodies.get(key) !== body) reason("conflicting_receipt_content"); else receiptBodies.set(key, body);
    }
    // Same-kind exact semantic retries collapse in the read projection only. Every
    // original source remains referenced; differing evidence and lifecycle kinds stay distinct.
    const normalized = new Map<string, Communication>();
    out.communications = out.communications.filter(c => {
      if (!c.provider.name || !c.provider.messageId || !["message", "attempt"].includes(c.kind)) return true;
      const { source: original, relatedSources, timestamps, deliveryEvents, classificationProvenance, ...semantic } = c;
      const key = hash([semantic, { ...timestamps, createdAt: null }, { ...classificationProvenance, source: null }]);
      const prior = normalized.get(key);
      if (!prior) { normalized.set(key, c); return true; }
      for (const ref of [original, ...relatedSources]) if (ref.table !== prior.source.table || ref.id !== prior.source.id) {
        if (!prior.relatedSources.some(s => s.table === ref.table && s.id === ref.id)) prior.relatedSources.push(ref);
      }
      for (const event of deliveryEvents) if (!prior.deliveryEvents.some(e => e.source.table === event.source.table && e.source.id === event.source.id)) prior.deliveryEvents.push(event);
      return false;
    });
    out.correspondenceCount = new Set(out.communications.filter(c => c.kind === "message" && c.direction === "inbound" || (c.lifecycle.providerAcceptance === "recorded" || !!integratedSnapshot && c.lifecycle.delivery === "delivered_provider_event")).map(c => c.provider.name && c.provider.messageId ? `${c.provider.name}:${c.provider.messageId}` : `${c.source.table}:${c.source.id}`)).size;
    for (const enrollment of out.outreach.sequences) {
      const acceptedMessages = out.communications.filter(c => c.kind === "message" && c.direction === "outbound" && c.lifecycle.providerAcceptance === "recorded" && c.enrollmentId === enrollment.source.id);
      const discrepancy = (code: string, detail: string, communications: Communication[] = []) => {
        reason(code); out.inconsistencies.push({ code, enrollmentSource: enrollment.source, communicationSources: communications.map(c => c.source), detail });
      };
      if (enrollment.status === "completed" && enrollment.nextActionAt) discrepancy("completed_enrollment_has_next_action", "Completed enrollment retains a next-action timestamp; no action is authorized or rescheduled");
      if (enrollment.currentStep === 0 && acceptedMessages.length) discrepancy("accepted_message_with_zero_step", "Receipt-backed outbound message and zero finalized step disagree; possible legacy/pending reconciliation, not silently repaired", acceptedMessages);
      else if (enrollment.currentStep !== null && acceptedMessages.some(c => c.step !== null && c.step > enrollment.currentStep!)) discrepancy("accepted_message_ahead_of_enrollment", "Source-linked accepted step exceeds recorded enrollment progress; review required", acceptedMessages.filter(c => c.step !== null && c.step > enrollment.currentStep!));
    }
    out.communications.sort((a,b) => { const at = a.timestamps.effectiveAt ? Date.parse(a.timestamps.effectiveAt) : Infinity, bt = b.timestamps.effectiveAt ? Date.parse(b.timestamps.effectiveAt) : Infinity; if (at !== bt) return at < bt ? -1 : 1; const x = a.source.table+":"+a.source.id,y=b.source.table+":"+b.source.id; return x<y?-1:x>y?1:0; });
    const replies = out.communications.filter(c => c.kind === "message" && c.direction === "inbound");
    const latest = replies.at(-1); if (latest) out.outreach.latestReply = { source: latest.source, at: latest.timestamps.effectiveAt, classification: latest.classification, classificationProvenance: latest.classificationProvenance };
    out.outreach.unsubscribeSources = own.leads.filter(r => r.unsubscribed === true).map(r => source("leads", r));
    out.outreach.unsubscribed = own.leads.some(r => r.unsubscribed === true) || out.outreach.suppression.some(r => r.reason === "unsubscribe") || replies.some(r => r.classification === "unsubscribe");
    out.outreach.hardBounceRecorded = out.outreach.suppression.some(r => r.reason === "hard_bounce") || out.communications.some(c => c.lifecycle.bounce === "hard");
    out.outreach.terminalSequenceRecorded = out.outreach.sequences.some(s => terminal.has(s.status || ""));
    const blocks = out.outreach.advisoryBlocks;
    if (replies.length) blocks.push("inbound_received"); if (out.outreach.suppression.length) blocks.push("suppression_recorded"); if (out.outreach.unsubscribed) blocks.push("unsubscribe_recorded"); if (out.outreach.hardBounceRecorded) blocks.push("hard_bounce_recorded");
    if (out.communications.some(c => c.lifecycle.bounce === "unknown")) blocks.push("bounce_review_required");
    if (out.outreach.terminalSequenceRecorded) blocks.push("terminal_sequence_recorded");
    if (["suppressed", "not_interested", "disqualified", "converted", "replied"].includes(str(person,"status") || "")) blocks.push("recipient_status_review_required");
    if (["no_reply_followup", "final_note"].includes(request.purpose) && !out.communications.some(c => c.kind === "message" && c.direction === "outbound" && c.lifecycle.providerAcceptance === "recorded")) blocks.push("prior_correspondence_unverified");
    if (out.outreach.campaigns.some(c => c.status !== "researching")) out.limitations.push("A campaign is paused/not researching; retrieval is not campaign activation or eligibility");
    const current = await read("prospects", { equals: { id: request.prospectId } });
    if (current.length !== 1 || id(current[0]) !== request.prospectId || hash(current[0]) !== hash(person)) reason("identity_changed_during_read");
    out.coverage = [...coverage.values()].sort((a,b) => a.table < b.table ? -1 : 1);
    if (str(person, "last_outbound_at") && !out.communications.some(c => c.direction === "outbound" && c.lifecycle.providerAcceptance === "recorded")) reason("recorded_activity_without_message");
    if (str(person, "last_inbound_at") && !out.communications.some(c => c.kind === "message" && c.direction === "inbound")) reason("recorded_activity_without_message");
    if (out.communications.length) out.historyState = out.communications.some(c => (c.kind === "message" && c.direction === "inbound") || c.lifecycle.providerAcceptance === "recorded" || !!integratedSnapshot && c.lifecycle.delivery === "delivered_provider_event") ? "recorded_history" : "drafts_only";
    else if (str(person,"last_inbound_at") || str(person,"last_outbound_at") || own.sequence_enrollments.some(r => Number(r.current_step)>0)) reason("recorded_activity_without_message");
    else if (!out.reasonCodes.length) out.historyState = "no_recorded_history";
    if (out.reasonCodes.some(c => c.startsWith("source_unavailable:") || c.startsWith("source_malformed:") || c.startsWith("source_count_unavailable:"))) out.status = "unavailable";
    else if (out.reasonCodes.some(c => ["source_scope_mismatch", "conflicting_receipt_content", "recipient_identity_conflict", "conflicting_campaign_links", "conflicting_receipt_links", "accepted_message_with_zero_step", "completed_enrollment_has_next_action", "accepted_message_ahead_of_enrollment"].includes(c))) out.status = "conflicting";
    else if (out.reasonCodes.length) out.status = "partial";
    if (out.status !== "complete" && !out.communications.length) out.historyState = "not_established";
    if (integratedSnapshot) {
      try { out.durableEvidence = projectEvidence(integratedSnapshot, out); }
      catch { out.communications = []; out.correspondenceCount = 0; out.status = "unavailable"; out.historyState = "not_established"; reason("integrated_evidence_invalid"); out.holdRecommended = true; return out; }
      if (out.historyState === "no_recorded_history" && out.durableEvidence.records.revisions.length) out.historyState = "drafts_only";
      if (!out.communications.length && out.durableEvidence.issues.some(i => i.startsWith("evidence_incomplete:"))) out.historyState = "not_established";
      blocks.push(...out.durableEvidence.advisoryHolds);
      for (const issue of out.durableEvidence.issues) { reason(issue); blocks.push(issue); }
      if (out.durableEvidence.issues.length && out.status === "complete") out.status = "partial";
      if (out.status !== "complete" && !out.communications.length) out.historyState = "not_established";
    }
    out.holdRecommended = out.status !== "complete" || blocks.length > 0;
    return out;
  };
}
