import Stripe from "stripe";
import { checkoutPaymentState, paymentReturnPath, safeCheckoutUrl } from "@/lib/payment-status";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { PRODUCT_KEYS } from "@/lib/products";
import { hashKey } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

// A create response can also be an idempotent replay. Match either receipt to
// the reviewed quote before persisting a session ID or disclosing a URL.
function matchesGuardedSession(session, request, proposal) {
  const metadata = session.metadata;
  return session.mode === "payment" &&
    metadata?.product_key === PRODUCT_KEYS.DEPOSIT &&
    metadata.payment_request_id === request.id &&
    metadata.proposal_id === proposal.id &&
    metadata.deal_id === request.deal_id &&
    metadata.payment_kind === request.payment_kind &&
    metadata.pricing_version === request.pricing_version &&
    session.amount_total === request.amount_due_now_cents &&
    session.currency === request.currency &&
    session.customer_email === proposal.recipient_email;
}

export async function GET(request) {
  if (!process.env.STRIPE_SECRET_KEY) {
    return new Response("Checkout is not configured", { status: 503 });
  }
  const token = new URL(request.url).searchParams.get("token") || "";
  if (token.length < 32) return new Response("Invalid payment link", { status: 400 });

  const tokenHash = hashKey(token);
  const db = getSupabaseAdmin();
  const { data: paymentRequest, error: requestError } = await db.from("payment_requests")
    .select("*,proposals(id,recipient_email,package_name,status,metadata,deal_id,prospect_id,subject,body_text,price,currency,deposit_url,expires_on,updated_at,approved_by,provider_message_id)")
    .eq("public_token_hash", tokenHash)
    .maybeSingle();
  if (requestError) return new Response("Payment lookup unavailable", { status: 503 });
  if (!paymentRequest) return new Response("Payment link not found", { status: 404 });
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, "");
  if (paymentRequest.status === "paid" && paymentRequest.stripe_checkout_session_id) return Response.redirect(`${origin}${paymentReturnPath(paymentRequest.stripe_checkout_session_id)}`, 303);
  const expiry = Date.parse(paymentRequest.expires_at);
  if (!["active", "checkout_created"].includes(paymentRequest.status)
      || !Number.isFinite(expiry) || expiry <= Date.now()) {
    return new Response("This payment link has expired or was already used", { status: 410 });
  }

  const proposal = Array.isArray(paymentRequest.proposals)
    ? paymentRequest.proposals[0]
    : paymentRequest.proposals;
  if (!proposal || !["approved", "sent"].includes(proposal.status)) {
    return new Response("Proposal is no longer payable", { status: 410 });
  }
  const guarded=process.env.EDDY_CLOSING_GUARDS_ENABLED==="true" ||
    Boolean(proposal.metadata?.closing_guarded || proposal.metadata?.closing_approval);
  if (guarded) {
    const { checkoutEvidence }=await import("@/lib/server/office/closing-guard");
    if (!await checkoutEvidence(db,proposal,paymentRequest)) {
      return new Response("This quote needs a fresh review before payment. Please contact Teamtastic.",{status:409});
    }
  } else if (paymentRequest.deal_id) {
    const { data: deal, error: dealError } = await db.from("deals").select("prospect_id").eq("id", paymentRequest.deal_id).maybeSingle();
    if (dealError || !deal) return new Response("Deal verification unavailable", { status: 503 });
    if (deal?.prospect_id) {
      const [{ data: datedLead, error: leadError }, { data: hold, error: holdError }] = await Promise.all([
        db.from("leads").select("id").eq("prospect_id", deal.prospect_id).not("preferred_event_date", "is", null).limit(1).maybeSingle(),
        db.from("event_capacity_holds").select("id").eq("deal_id", paymentRequest.deal_id).in("status", ["tentative", "confirmed"]).or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).limit(1).maybeSingle(),
      ]);
      if (leadError || holdError) return new Response("Event capacity verification unavailable", { status: 503 });
      if (datedLead && !hold) return new Response("The requested event date must be reconfirmed before payment. Please contact Teamtastic.", { status: 409 });
    }
  }

  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: "2026-06-24.dahlia",
    });
    if (paymentRequest.stripe_checkout_session_id) {
      const existing = await stripe.checkout.sessions.retrieve(paymentRequest.stripe_checkout_session_id, { expand: ["payment_intent.latest_charge"] });
      if (guarded && (existing.id !== paymentRequest.stripe_checkout_session_id ||
          !matchesGuardedSession(existing, paymentRequest, proposal))) {
        return new Response("Payment details require review.",{status:409});
      }
      if (["paid", "pending", "action_required", "refunded", "partially_refunded"].includes(checkoutPaymentState(existing).status)) return Response.redirect(`${origin}${paymentReturnPath(existing.id)}`, 303);
      if (existing.status !== "open" || !safeCheckoutUrl(existing.url)) return new Response("This checkout is no longer available. Please request a refreshed payment link.", { status: 410 });
      return Response.redirect(existing.url, 303);
    }
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ...(process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION ? { payment_method_configuration: process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION } : {}),
      customer_email: proposal.recipient_email,
      success_url: `${origin}/?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?payment=cancelled`,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: paymentRequest.currency,
          unit_amount: paymentRequest.amount_due_now_cents,
          product_data: { name: guarded
            ? proposal.package_name + (paymentRequest.payment_kind==="deposit" ? " — Deposit" : " — Full payment")
            : proposal.package_name },
        },
      }],
      metadata: {
        product_key: PRODUCT_KEYS.DEPOSIT,
        payment_request_id: paymentRequest.id,
        proposal_id: proposal.id,
        deal_id: paymentRequest.deal_id || "",
        payment_kind: paymentRequest.payment_kind,
        pricing_version: paymentRequest.pricing_version,
      },
    }, {
      idempotencyKey: `payment-request/${paymentRequest.id}`,
    });

    if (!session.id || !safeCheckoutUrl(session.url)) return new Response("Checkout provider response unavailable. Please retry this link.", { status: 503 });
    if (guarded && (session.status !== "open" || session.payment_status !== "unpaid" ||
        !matchesGuardedSession(session, paymentRequest, proposal))) {
      return new Response("Payment details require review.", { status: 409 });
    }
    const linkage = db.from("payment_requests").update({
      stripe_checkout_session_id: session.id,
      status: "checkout_created",
      updated_at: new Date().toISOString(),
    }).eq("id", paymentRequest.id).in("status", ["active", "checkout_created"]);
    if (guarded) linkage.eq("updated_at",paymentRequest.updated_at).eq("status","active")
      .is("stripe_checkout_session_id",null).gt("expires_at",new Date().toISOString());
    const { data: linked, error: linkError } = await linkage.select("id").single();
    if (linkError || !linked) return new Response("Checkout linkage failed. Please retry this link.", { status: 503 });
    return Response.redirect(session.url, 303);
  } catch { return new Response("Checkout provider is temporarily unavailable. Please retry this link.", { status: 503 }); }
}
