import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { sendViaResend } from "@/lib/server/email";
import { HTTP_TIMEOUT_MS } from "@/lib/server/http";
import { audit, clean } from "./shared";

function recommendedPackage(lead) {
  if (lead.package_interest === "large-event-production" || /150|200|300/.test(lead.team_size || "")) return "Large-Group Holiday Production";
  if (lead.package_interest === "custom-year-in-review") return "Custom Year-in-Review Show";
  return "Hosted Teamtastic Holiday Game Show";
}

export async function createSalesResponseDraft(user, formData) {
  const leadId = clean(formData.get("lead_id"), 50);
  const type = clean(formData.get("response_type"), 30);
  if (type === "deposit_request") return { ok:false, errorCode:"payment_review_required" };
  if (!leadId || !["availability", "discovery_call", "proposal"].includes(type)) {
    return { ok: false, errorCode: "invalid_draft" };
  }

  const db = getSupabaseAdmin();
  const { data: lead } = await db.from("leads").select("*").eq("id", leadId).single();
  if (!lead?.email) return { ok: false, errorCode: "lead_missing" };

  const [{ data: deal }, { data: hold }] = await Promise.all([
    db.from("deals").select("id,title,package_name,expected_value").eq("prospect_id", lead.prospect_id).eq("outcome", "open").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("event_capacity_holds").select("id,status,starts_at,ends_at,expires_at").eq("lead_id", lead.id).in("status", ["tentative", "confirmed"]).or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).limit(1).maybeSingle(),
  ]);

  const pkg = deal?.package_name || recommendedPackage(lead);
  const first = lead.name?.split(" ")[0] || "there";
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.teamtastic.events").replace(/\/$/, "");
  const schedule = [lead.preferred_event_date, lead.preferred_time, lead.event_timezone].filter(Boolean).join(" · ");
  const capacity = `Your requested timing is ${schedule || "not fully confirmed yet"}. I will verify availability before confirming the date.`;

  const extras = {
    availability: ["Your Teamtastic holiday event request", `${capacity}\n\nBased on your ${lead.team_size || "team"} group and preferences, I recommend the ${pkg}.`],
    discovery_call: ["Choose a time for your Teamtastic planning call", `The quickest next step is a 15-minute planning call. Choose a time here: ${site}/book\n\n${capacity}`],
    proposal: [`Next steps for your ${pkg}`, `${capacity}\n\nThe ${pkg} is the strongest fit for your team. I can prepare exact scope and pricing once we confirm the final attendee count and customization.`],
  };
  const [subject, core] = extras[type];
  const body = `Hi ${first},\n\n${core}\n\nMichael\nTeamtastic`;
  const snapshot = { hold_id: hold?.id || null, status: hold?.status || "not_held", requested_date: lead.preferred_event_date, preferred_time: lead.preferred_time, timezone: lead.event_timezone };

  const { data: draft, error } = await db.from("sales_response_drafts").insert({
    lead_id: lead.id, prospect_id: lead.prospect_id, deal_id: deal?.id || null, response_type: type,
    recipient_email: lead.email, recommended_package: pkg, subject, generated_body: body, body_text: body,
    capacity_snapshot: snapshot, generated_by: user.email,
  }).select("id").single();
  if (!error) {
    await db.from("sales_response_revisions").insert({
      response_id: draft.id, revision_type: "generated", subject, body_text: body, actor: user.email,
      metadata: { response_type: type, capacity_snapshot: snapshot },
    });
  }
  await audit("create_sales_response_draft", user, { lead_id: leadId, response_id: draft?.id, response_type: type, package: pkg }, lead.prospect_id, error ? "failed" : "completed", error?.message);
  return { ok: !error, errorCode: error ? "draft_failed" : undefined };
}

// Check the browser's canonical host as well as the literal text. Encoded
// characters and international dot separators can resolve to the same site.
function includesCheckoutLink(text) {
  if (/proposal-checkout|(?:checkout|buy)\.stripe\.com/i.test(text)) return true;
  for (const raw of text.match(/https?:\/\/[^\s<>"']+/gi) || []) {
    try {
      const url = new URL(raw);
      if (/^(?:checkout|buy)\.stripe\.com\.?$/.test(url.hostname) ||
          /proposal-checkout/i.test(decodeURIComponent(url.pathname))) return true;
    } catch {
      // An invalid URL must not prevent checks of other links in the reply.
    }
  }
  return false;
}

export async function approveAndSendSalesResponse(user, formData) {
  const id = clean(formData.get("id"), 50);
  const subject = clean(formData.get("subject"), 300);
  const body = clean(formData.get("body_text"), 10000);
  if (!id || !subject || !body) return { ok: false, errorCode: "response_incomplete" };

  const db = getSupabaseAdmin();
  const { data: draft, error: readError } = await db.from("sales_response_drafts").select("*").eq("id", id).in("status", ["draft", "send_failed"]).single();
  if (readError || !draft) return { ok: false, errorCode: "response_unavailable" };
  // Previously generated deposit drafts and pasted checkout links cannot bypass quote review.
  if (draft.response_type === "deposit_request" ||
      includesCheckoutLink([subject, body, draft.body_text].join("\n"))) {
    return { ok:false, errorCode:"payment_review_required" };
  }

  const approvedAt = new Date().toISOString();
  const { data: claimed, error: claimError } = await db.from("sales_response_drafts").update({
    subject, body_text: body, status: "sending", approved_by: user.email, approved_at: approvedAt, last_error: null,
  }).eq("id", id).in("status", ["draft", "send_failed"]).select("id").maybeSingle();
  if (claimError || !claimed) return { ok: false, errorCode: "response_claim_failed" };

  const { error: revisionError } = await db.from("sales_response_revisions").insert({
    response_id: id, revision_type: "approved_edit", subject, body_text: body, actor: user.email,
    metadata: { edited: subject !== draft.subject || body !== draft.generated_body },
  });

  if (revisionError) {
    await db.from("sales_response_drafts").update({ status: "draft", last_error: "Approval history could not be saved" }).eq("id", id).eq("status", "sending");
    return { ok: false, errorCode: "response_approval_failed" };
  }

  const from = process.env.INTERNAL_NOTIFICATION_EMAIL
    ? `Teamtastic <${process.env.INTERNAL_NOTIFICATION_EMAIL}>`
    : process.env.RESEND_FROM_EMAIL;
  if (!process.env.RESEND_API_KEY || !from) {
    await db.from("sales_response_drafts").update({ status: "send_failed", last_error: "Email provider not configured" }).eq("id", id);
    return { ok: false, errorCode: "email_not_configured" };
  }

  const { reserved, sent, providerMessageId, reason } = await sendViaResend(db, {
    messageType: "proposal",
    recipient: draft.recipient_email,
    from,
    subject,
    text: body,
    idempotencyKey: `sales-response/${id}`,
    timeoutMs: HTTP_TIMEOUT_MS.slow,
  });

  if (!reserved) {
    await db.from("sales_response_drafts").update({ status: "draft", last_error: reason }).eq("id", id);
    return { ok: false, errorCode: encodeURIComponent(reason) };
  }

  if (!sent) {
    await db.from("sales_response_drafts").update({ status: "send_failed", last_error: reason }).eq("id", id);
    await db.from("sales_response_revisions").insert({
      response_id: id, revision_type: "failed", subject, body_text: body, actor: user.email, metadata: { error: reason },
    });
    await audit("send_sales_response", user, { response_id: id }, draft.prospect_id, "failed", reason);
    return { ok: false, errorCode: "send_failed" };
  }

  if (!providerMessageId) return { ok: false, errorCode: "response_reconcile_required" };
  const sentAt = new Date().toISOString();
  const { data: finalized, error: finalizeError } = await Promise.resolve(db.rpc("finalize_sales_response_send", {
    p_response_id: id, p_provider_message_id: providerMessageId, p_from_address: from,
    p_subject: subject, p_body_text: body, p_sent_at: sentAt, p_actor: user.email,
  })).catch(() => ({ data: null, error: true }));
  if (finalizeError || !finalized?.finalized) {
    await db.from("sales_response_drafts").update({ status: "reconcile_required", provider_message_id: providerMessageId, sent_at: sentAt, last_error: "Email accepted; history needs reconciliation" }).eq("id", id).eq("status", "sending");
    await db.from("tasks").insert({ prospect_id: draft.prospect_id, title: "Reconcile sent Website reply", description: `Email provider accepted Website reply ${id}. Record delivery without resending. Provider message: ${providerMessageId}.`, priority: "urgent", source: "sales_response_reconciliation", fingerprint: `sales-response:reconcile:${id}` });
    await audit("send_sales_response", user, { response_id: id, provider_message_id: providerMessageId }, draft.prospect_id, "reconcile_required");
    return { ok: false, errorCode: "response_reconcile_required" };
  }
  return { ok: true };
}

// Recovery only records an already accepted email. It never calls the email provider.
export async function reconcileSalesResponseSend(user, formData) {
  const id = clean(formData.get("id"), 50);
  if (!id) return { ok: false, errorCode: "response_not_reconcilable" };
  const db = getSupabaseAdmin();
  const { data: draft, error } = await db.from("sales_response_drafts").select("*").eq("id", id).eq("status", "reconcile_required").maybeSingle();
  if (error || !draft?.provider_message_id || !draft.sent_at) return { ok: false, errorCode: "response_not_reconcilable" };
  const from = process.env.INTERNAL_NOTIFICATION_EMAIL ? `Teamtastic <${process.env.INTERNAL_NOTIFICATION_EMAIL}>` : process.env.RESEND_FROM_EMAIL;
  if (!from) return { ok: false, errorCode: "email_not_configured" };
  const { data: finalized, error: finalizeError } = await Promise.resolve(db.rpc("finalize_sales_response_send", {
    p_response_id: id, p_provider_message_id: draft.provider_message_id, p_from_address: from,
    p_subject: draft.subject, p_body_text: draft.body_text, p_sent_at: draft.sent_at, p_actor: user.email,
  })).catch(() => ({ data: null, error: true }));
  return finalizeError || !finalized?.finalized ? { ok: false, errorCode: "response_reconcile_failed" } : { ok: true };
}
