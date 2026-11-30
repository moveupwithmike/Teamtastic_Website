import Stripe from "stripe";
import { resolveInquiryPaymentRequest, CheckoutRequestError } from "@/lib/server/checkout-request";
import { safeCheckoutUrl } from "@/lib/payment-status";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { calculateHostedPrice, fixedDepositPrice, PRICING_VERSION } from "@/lib/server/pricing";
import { PRODUCT_KEYS } from "@/lib/products";
import { validTimeZone, dateInTimeZone } from "@/lib/server/booking-time";
import { hashKey } from "@/lib/server/rate-limit";
import { clean } from "@/lib/server/validation";

export const runtime = "nodejs";

function siteOrigin(request) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/$/, "");
  return new URL(request.url).origin;
}

export async function POST(request) {
  if (!process.env.STRIPE_SECRET_KEY) {
    return NextResponse.json({ error: "checkout_not_configured" }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "invalid_checkout_request" }, { status: 400 });
  const submissionId = clean(body.submissionId, 50);
  const paymentKind = clean(body.paymentKind, 40);
  if (!submissionId || !["estimated_event", "corporate_deposit", "family_deposit"].includes(paymentKind)) {
    return NextResponse.json({ error: "invalid_checkout_request" }, { status: 400 });
  }

  const db = getSupabaseAdmin();
  const { data: lead, error: leadError } = await db.from("leads")
    .select("id,submission_id,email,name,context,prospect_id,preferred_event_date,event_timezone,preferred_time")
    .eq("submission_id", submissionId)
    .maybeSingle();
  if (leadError) return NextResponse.json({ error: "lead_lookup_unavailable" }, { status: 503 });
  if (!lead) return NextResponse.json({ error: "lead_not_found" }, { status: 404 });

  // The inquiry offers time-of-day buckets, not an agreed event slot. A
  // reviewed hold is the authority to collect payment for a requested date.
  if (lead.preferred_event_date) {
    const { data: hold, error: holdError } = await db.from("event_capacity_holds")
      .select("id,starts_at").eq("lead_id", lead.id).in("status", ["tentative", "confirmed"])
      .gt("starts_at", new Date().toISOString())
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).limit(1).maybeSingle();
    if (holdError) return NextResponse.json({ error: "capacity_verification_unavailable" }, { status: 503 });
    if (!hold || !validTimeZone(lead.event_timezone)
        || dateInTimeZone(new Date(hold.starts_at), lead.event_timezone) !== lead.preferred_event_date) {
      return NextResponse.json({ error: "event_capacity_unavailable", reason: "Confirm the exact event slot with Teamtastic before payment." }, { status: 409 });
    }
  }

  let amountCents;
  let label;
  let pricingInputs = {};
  if (paymentKind === "estimated_event") {
    const context = lead.context || {};
    const priced = calculateHostedPrice({
      players: context.estimator_players,
      packageType: context.estimator_package,
      addOns: context.estimator_add_ons,
    });
    amountCents = priced.amountCents;
    pricingInputs = priced.normalizedInputs;
    label = `${priced.normalizedInputs.packageType === "premium" ? "Premium" : "Core"} Hosted Teamtastic Event`;
  } else {
    const fixed = fixedDepositPrice(paymentKind);
    amountCents = fixed.amountCents;
    label = fixed.label;
  }

  const fingerprint = hashKey(JSON.stringify({
    leadId: lead.id,
    paymentKind,
    amountCents,
    pricingInputs,
    pricingVersion: PRICING_VERSION,
  }));

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2026-06-24.dahlia" });
  try {
    const resolved = await resolveInquiryPaymentRequest(db, stripe, fingerprint, {
      lead_id: lead.id,
      source: paymentKind === "estimated_event" ? "pricing_quiz" : paymentKind,
      payment_kind: paymentKind === "estimated_event" ? "full_payment" : "deposit",
      quoted_total_cents: amountCents, amount_due_now_cents: amountCents,
      currency: "usd", pricing_version: PRICING_VERSION, pricing_inputs: pricingInputs,
      status: "active", expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
    if (resolved.url) return NextResponse.json({ url: resolved.url });
    const paymentRequest = resolved.paymentRequest;
    const origin = siteOrigin(request);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ...(process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION ? { payment_method_configuration: process.env.STRIPE_PAYMENT_METHOD_CONFIGURATION } : {}),
      customer_email: lead.email,
      client_reference_id: lead.submission_id,
      success_url: `${origin}/?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?payment=cancelled`,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: amountCents,
          product_data: { name: label },
        },
      }],
      metadata: {
        product_key: PRODUCT_KEYS.DEPOSIT,
        payment_request_id: paymentRequest.id,
        lead_id: lead.id,
        submission_id: lead.submission_id,
        payment_kind: paymentKind,
        pricing_version: PRICING_VERSION,
      },
    }, {
      idempotencyKey: `payment-request/${paymentRequest.id}`,
    });

    if (!session.id || !safeCheckoutUrl(session.url)) return NextResponse.json({ error: "checkout_provider_response_unavailable" }, { status: 503 });
    const { data: linked, error: linkError } = await db.from("payment_requests").update({
      stripe_checkout_session_id: session.id,
      status: "checkout_created",
    }).eq("id", paymentRequest.id).in("status", ["active", "checkout_created"]).select("id").single();
    if (linkError || !linked) return NextResponse.json({ error: "checkout_linkage_failed" }, { status: 503 });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    return NextResponse.json({ error: error instanceof CheckoutRequestError ? error.code : "checkout_provider_unavailable" }, { status: error instanceof CheckoutRequestError ? error.status : 503 });
  }
}
