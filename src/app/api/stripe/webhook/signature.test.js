// @vitest-environment node
import Stripe from "stripe";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
const db = createSupabaseAdminMock({ rpc: { reconcile_checkout_payment: { data: { payment: { payment_status: "unpaid" }, eligible: false }, error: null } } });
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => db }));
const originalEnv = { ...process.env };
beforeEach(() => { process.env.STRIPE_SECRET_KEY = "sk_test_signature_fixture"; process.env.STRIPE_WEBHOOK_SECRET = "whsec_signature_fixture"; vi.clearAllMocks(); });
afterEach(() => { process.env = { ...originalEnv }; });
it("verifies a real Stripe SDK signature over the unmodified raw HTTP body", async () => {
  const payload = JSON.stringify({ id: "evt_signature_fixture", object: "event", livemode: false, type: "checkout.session.completed", created: Math.floor(Date.now()/1000), data: { object: { id: "cs_signature_fixture", object: "checkout.session", mode: "payment", payment_status: "unpaid", amount_total: 20000, currency: "usd", metadata: { product_key: "hosted_event_deposit" } } } });
  const stripe = new Stripe("sk_test_signature_fixture");
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const { POST } = await import("./route.js");
  const send = (body) => POST(new Request("https://example.test/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": signature }, body }));
  expect((await send(payload)).status).toBe(200);
  expect(db.rpc).toHaveBeenCalledWith("reconcile_checkout_payment", expect.objectContaining({ p_payment_status: "unpaid" }));
  expect((await send(payload+" ")).status).toBe(400);
});
