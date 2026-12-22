import { sendViaResend, type EmailSendOptions } from "./email.ts";
import { withCoordinatedHandoff } from "./marketing-handoff.ts";

// The database claim survives crashes and outlives the provider's idempotency window.
// Only a denied reservation or an explicit handoff denial (no provider call) can retry.
type Db = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>; from: (table: string) => any };
export async function deliverMarketingEmail(
  db: Db, sourceId: string, stepType: string | null, options: EmailSendOptions,
  sendEmail: typeof sendViaResend = sendViaResend,
) {
  const message = { from: options.from, to: options.recipient, subject: options.subject, text: options.text, html: options.html, reply_to: options.reply_to };
  const { data: claim, error: claimError } = await db.rpc("begin_marketing_email_attempt", {
    p_key: options.idempotencyKey, p_kind: options.messageType,
    p_source_id: sourceId, p_step_type: stepType, p_message: message,
  });
  if (claimError || !claim?.allowed) return { recorded: false, blocked: false, reason: claimError?.message || claim?.status || "claim_failed" };
  const attemptId = claim.attempt_id;
  let handoffToken: string | null = null;
  const guardedOptions: EmailSendOptions = options.messageType === "prospecting" ? {
    ...options,
    beforeProvider: async (actualMessage) => {
      if (!options.handoffSessionFactory) return { allowed: false, reason: "handoff_coordinator_required" };
      const { data, error } = await db.rpc("prepare_marketing_email_handoff", {
        p_attempt_id: attemptId,
        p_message: actualMessage,
      });
      // This RPC may have committed its one-time handoff marker before its response
      // was lost. Never turn an error or malformed response into a retryable denial.
      if (error || !data || typeof data.allowed !== "boolean") throw new Error("marketing_handoff_unverified");
      if (data.allowed === false && data.no_handoff !== true) throw new Error("marketing_handoff_unverified");
      if (data.allowed === true) {
        if (typeof data.handoff_token !== "string" || !data.handoff_token) throw new Error("marketing_handoff_token_missing");
        handoffToken = data.handoff_token;
      }
      return { allowed: data.allowed, reason: data.reason || "marketing_handoff_denied" };
    },
    withProviderHandoff: (actualMessage, invoke) => {
      if (!options.handoffSessionFactory || !handoffToken) throw new Error("handoff_coordinator_unverified");
      const token = handoffToken;
      handoffToken = null; // one-use local capability; never retry a failed handoff.
      return withCoordinatedHandoff(options.handoffSessionFactory, attemptId, token, actualMessage, invoke);
    },
  } : options;
  let result;
  try { result = await sendEmail(db, guardedOptions); }
  catch (error) {
    // An exception may happen after the provider accepted the message. Never retry it.
    await db.rpc("settle_marketing_email_attempt", { p_attempt_id: attemptId, p_provider_message_id: null, p_accepted_at: null, p_reserved: true, p_error: String(error) });
    return { recorded: false, blocked: false, reason: "delivery_uncertain", attemptId };
  }
  const accepted = result.sent && !!result.providerMessageId;
  const { error: receiptError } = await db.rpc("settle_marketing_email_attempt", {
    p_attempt_id: attemptId, p_provider_message_id: accepted ? result.providerMessageId : null,
    p_accepted_at: accepted ? new Date().toISOString() : null,
    p_reserved: result.handoffDenied === true ? false : result.reserved, p_error: result.reason,
  });
  if (receiptError) return { recorded: false, blocked: false, reason: "receipt_save_failed", attemptId, providerMessageId: result.providerMessageId };
  if (!accepted) return { recorded: false, blocked: !result.reserved || result.handoffDenied === true, reason: result.reason || "delivery_uncertain", attemptId };
  const { data: final, error: finalError } = await db.rpc("finalize_marketing_email_attempt", { p_attempt_id: attemptId });
  return { recorded: !finalError && final?.finalized === true, blocked: false,
    reason: finalError?.message || (final?.finalized ? null : "history_repair_required"), attemptId, providerMessageId: result.providerMessageId };
}

// History-only recovery runs even while sending is off. It never calls a provider.
export async function recoverMarketingHistory(db: Db, kind: "prospecting" | "nurture") {
  const { data: attempts, error } = await db.from("marketing_email_attempts").select("id")
    .eq("kind", kind).eq("status", "accepted").order("created_at").limit(25);
  if (error) return { recovered: 0, errors: 1 };
  let recovered = 0, errors = 0;
  for (const attempt of attempts || []) {
    const { data, error } = await db.rpc("finalize_marketing_email_attempt", { p_attempt_id: attempt.id });
    if (error || !data?.finalized) errors++; else recovered++;
  }
  return { recovered, errors };
}
