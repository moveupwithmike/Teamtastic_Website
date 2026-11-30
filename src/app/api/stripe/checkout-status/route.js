import Stripe from "stripe";
import { NextResponse } from "next/server";
import { classifyStripeSession, PRODUCT_KEYS } from "@/lib/products";
import { checkoutPaymentState, safeCheckoutUrl, safeVerificationUrl } from "@/lib/payment-status";
import { hashKey, rateLimited, RATE_LIMIT_TIERS } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });

export async function GET(request) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return json({ error: "payment_status_not_configured" }, 503);
  const sessionId = new URL(request.url).searchParams.get("session_id") || "";
  const prefix = key.includes("_test_") ? "cs_test_" : "cs_live_";
  if (sessionId.length > 255 || !sessionId.startsWith(prefix) || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) return json({ error: "invalid_session_reference" }, 400);
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(hashKey("payment-status", client, sessionId), RATE_LIMIT_TIERS.frequent)) return json({ error: "too_many_status_checks" }, 429);
  try {
    const stripe = new Stripe(key, { apiVersion: "2026-06-24.dahlia" });
    const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent.latest_charge"] });
    if (session.livemode !== !key.includes("_test_")) return json({ error: "payment_mode_mismatch" }, 400);
    if (session.mode !== "payment" || ![PRODUCT_KEYS.DEPOSIT, PRODUCT_KEYS.CUSTOM_CONTENT].includes(classifyStripeSession(session))) return json({ error: "website_payment_not_found" }, 404);
    const state = checkoutPaymentState(session);
    // Only nonpersonal status/amount fields leave the server. This is read-only:
    // a browser return never authorizes fulfillment, a new payment or an email.
    const intent = typeof session.payment_intent === "object" ? session.payment_intent : null;
    const verificationUrl = state.status === "action_required" ? safeVerificationUrl(intent?.next_action?.verify_with_microdeposits?.hosted_verification_url) : null;
    return json({ ...state, verificationUrl, checkoutUrl: session.status === "open" ? safeCheckoutUrl(session.url) : null });
  } catch (error) {
    return json({ error: error?.code === "resource_missing" ? "payment_not_found" : "payment_status_unavailable" }, error?.code === "resource_missing" ? 404 : 503);
  }
}
