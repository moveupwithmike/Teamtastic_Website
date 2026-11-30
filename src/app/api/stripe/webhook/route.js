import Stripe from "stripe";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { captureServerEvent } from "@/lib/server/posthog";
import { sendViaResend } from "@/lib/server/email";
import { classifyStripeSession, PRODUCTS, PRODUCT_KEYS } from "@/lib/products";

export const runtime = "nodejs";

const REFUND_EVENT_TYPES = new Set(["refund.created", "refund.updated", "refund.failed"]);

async function handleRefundEvent(supabase, event, sandboxReconciliation) {
  const refund = event.data.object;
  const paymentIntentId = typeof refund.payment_intent === "string"
    ? refund.payment_intent
    : refund.payment_intent?.id || null;
  const chargeId = typeof refund.charge === "string" ? refund.charge : refund.charge?.id || null;

  const { data, error } = await supabase.rpc(sandboxReconciliation ? "reconcile_sandbox_stripe_refund" : "reconcile_stripe_refund", {
    ...(sandboxReconciliation ? { p_livemode: false } : {}),
    p_stripe_refund_id: refund.id,
    p_stripe_payment_intent_id: paymentIntentId,
    p_stripe_charge_id: chargeId,
    p_amount_cents: refund.amount || 0,
    p_currency: (refund.currency || "usd").toLowerCase(),
    p_status: refund.status || "pending",
    p_reason: refund.reason || null,
    p_failure_reason: refund.failure_reason || null,
    p_stripe_refund_created_at: new Date(refund.created * 1000).toISOString(),
    p_stripe_event_created_at: new Date(event.created * 1000).toISOString(),
    p_stripe_event_id: event.id,
  });
  if (error) {
    console.error("Refund reconciliation failed", { code: error.code, event: event.id, refund: refund.id });
    return new Response("Refund reconciliation failed", { status: 503 });
  }
  if (!data?.reconciled) {
    console.error("Refund reconciliation rejected", { event: event.id, refund: refund.id, reason: data?.reason });
    return new Response("Refund reconciliation rejected", { status: 200 });
  }
  return new Response("Processed", { status: 200 });
}

async function notifyMichael(payment, lead) {
  if (lead?.context?.synthetic_test === true || payment.livemode === false) return true;
  const product = PRODUCTS[payment.product_key] || PRODUCTS[PRODUCT_KEYS.UNCLASSIFIED];
  const subject = payment.review_event ? `Payment needs review: ${payment.stripe_session_id}` : lead
    ? `${product.name} received from ${lead.name}`
    : `${product.name} received — lead match needed`;
  const details = [
    `Product: ${product.name}`,
    `Amount: ${(payment.amount_total / 100).toFixed(2)} ${payment.currency.toUpperCase()}`,
    `Email: ${payment.customer_email || "Unavailable"}`,
    `Stripe session: ${payment.stripe_session_id}`,
    lead ? `Lead: ${lead.name} (${lead.company || "No company"})` : "No matching lead was found.",
  ].join("\n");

  if (!process.env.RESEND_API_KEY || !process.env.INTERNAL_NOTIFICATION_EMAIL) return false;

  const { reserved, sent, reason } = await sendViaResend(getSupabaseAdmin(), {
    messageType: "internal_notification",
    recipient: process.env.INTERNAL_NOTIFICATION_EMAIL,
    subject,
    text: details,
    idempotencyKey: payment.review_event
      ? `stripe-payment-review/${payment.review_event}`
      : `stripe-deposit-alert/${payment.stripe_session_id}`,
  });
  if (!reserved) {
    console.error("Deposit alert blocked by email policy", {
      session: payment.stripe_session_id,
      reason,
    });
    return false;
  }
  if (!sent) {
    console.error("One or more deposit alerts failed", { session: payment.stripe_session_id });
  }
  return sent;
}

async function prepareClientLifecycle(supabase, stripeEventId) {
  const { data: current, error: readError } = await supabase
    .from("stripe_events")
    .select("lifecycle_attempts")
    .eq("id", stripeEventId)
    .maybeSingle();
  if (readError) return false;
  const nextAttempt = (current?.lifecycle_attempts || 0) + 1;
  const { data, error } = await supabase.rpc("process_paid_conversion", {
    p_stripe_event_id: stripeEventId,
  });
  if (error) {
    console.error("Paid client conversion failed", { stripeEventId, code: error.code });
    await supabase.from("stripe_events").update({
      lifecycle_status: "failed",
      lifecycle_attempts: nextAttempt,
      lifecycle_error: error.code || "conversion_failed",
      lifecycle_processed_at: new Date().toISOString(),
    }).eq("id", stripeEventId);
    return false;
  }
  const reason = data?.reason || data?.status;
  const lifecycleStatus = data?.converted
    ? (data.status === "needs_event_details" ? "needs_event_details" : "converted")
    : reason === "phase4_lifecycle_disabled" || reason === "master_kill_switch"
      ? "skipped"
      : reason === "needs_lead_match"
        ? "needs_lead_match"
        : "skipped";
  const { error: writeError } = await supabase.from("stripe_events").update({
    lifecycle_status: lifecycleStatus,
    lifecycle_attempts: nextAttempt,
    lifecycle_error: data?.converted ? null : reason || null,
    lifecycle_processed_at: new Date().toISOString(),
  }).eq("id", stripeEventId);
  return !writeError && data?.converted === true;
}

const CHECKOUT_EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed", "checkout.session.expired"]);
const uuidOrNull = (value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;

export async function POST(request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const apiKey = process.env.STRIPE_SECRET_KEY;
  if (!secret || !apiKey) return new Response("Stripe webhook is not configured", { status: 503 });
  const stripe = new Stripe(apiKey);
  let event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature"), secret);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }
  if (event.livemode !== !apiKey.includes("_test_")) return new Response("Stripe mode mismatch", { status: 400 });
  const supabase = getSupabaseAdmin();
  // Opt in only after the separate sandbox database functions are installed.
  const sandboxReconciliation = event.livemode === false && process.env.STRIPE_SANDBOX_RECONCILIATION_ENABLED === "true";
  if (REFUND_EVENT_TYPES.has(event.type)) return handleRefundEvent(supabase, event, sandboxReconciliation);
  if (!CHECKOUT_EVENTS.has(event.type)) return new Response("Ignored", { status: 200 });
  const session = /** @type {Stripe.Checkout.Session} */ (event.data.object);
  if (session.metadata?.payment_request_id && !uuidOrNull(session.metadata.payment_request_id)) {
    return new Response("Invalid payment request reference", { status: 400 });
  }
  if (session.mode !== "payment") return new Response("Ignored", { status: 200 });
  // These contracts belong to the Games webhook, which is registered on the
  // same Stripe account. Do not give them a second Website lifecycle.
  if (["host_upgrade", "hosted_event_deposit"].includes(session.metadata?.payment_kind)
      && !session.metadata?.product_key) return new Response("Owned by Games", { status: 200 });
  const productKey = classifyStripeSession(session);
  const { data: receipt, error } = await supabase.rpc(sandboxReconciliation ? "reconcile_sandbox_checkout_payment" : "reconcile_checkout_payment", {
    p_event_id: event.id, p_session_id: session.id,
    p_payment_request_id: uuidOrNull(session.metadata?.payment_request_id),
    p_payment_intent_id: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id || null,
    p_amount_total: session.amount_total ?? 0, p_currency: (session.currency || "").toLowerCase(),
    p_payment_status: event.type === "checkout.session.async_payment_failed" ? "failed"
      : event.type === "checkout.session.expired" ? "expired" : session.payment_status || "unpaid",
    p_submission_id: uuidOrNull(session.metadata?.submission_id || session.client_reference_id),
    p_customer_email: session.customer_details?.email?.trim().toLowerCase() || null,
    p_product_key: productKey, p_paid_at: new Date(event.created * 1000).toISOString(), p_livemode: event.livemode,
  });
  if (error || !receipt?.payment) {
    console.error("Checkout reconciliation failed", { code: error?.code || "missing_receipt", event: event.id });
    return new Response("Persistence failed", { status: 503 });
  }
  const payment = receipt.payment;
  if (payment.payment_status !== "paid") return new Response(
    ["failed", "expired"].includes(payment.payment_status) ? "Payment not completed" : "Awaiting payment", { status: 200 });
  let lead = null;
  if (payment.lead_id) {
    const result = await supabase.from("leads").select("*").eq("id", payment.lead_id).maybeSingle();
    if (result.error) return new Response("Lead lookup failed", { status: 503 });
    lead = result.data;
  }
  if (!receipt.eligible) {
    const alerted = await notifyMichael({ ...payment, review_event: event.id }, lead);
    return new Response(alerted ? "Payment requires review" : "Alert delivery failed", { status: alerted ? 200 : 503 });
  }
  const alreadyConverted = ["converted", "needs_event_details"].includes(payment.lifecycle_status);
  const converted = alreadyConverted || await prepareClientLifecycle(supabase, payment.id);
  const alertAlreadySent = payment.alert_status === "sent";
  const alertSent = alertAlreadySent || await notifyMichael(payment, lead);
  if (!alertAlreadySent) {
    const { error: alertError } = await supabase.from("stripe_events").update({
      alert_status: alertSent ? "sent" : "failed", alert_attempts: (payment.alert_attempts || 0) + 1,
      alert_error: alertSent ? null : "Alert delivery failed",
    }).eq("id", payment.id);
    if (alertError) return new Response("Alert recording failed", { status: 503 });
  }
  if (!converted) return new Response("Client handoff needs reconciliation", { status: 503 });
  if (!alertSent) return new Response("Alert delivery failed", { status: 503 });
  if (!receipt.duplicate && !lead?.context?.synthetic_test) {
    await captureServerEvent(PRODUCTS[productKey].analyticsEvent, payment.submission_id || session.id, {
      matched: Boolean(lead), product_key: productKey, amount: payment.amount_total,
      currency: payment.currency, payment_kind: payment.payment_kind, source: lead?.lead_source,
    }).catch(() => {});
  }
  return new Response(receipt.duplicate ? "Already processed" : "Processed", { status: 200 });
}
