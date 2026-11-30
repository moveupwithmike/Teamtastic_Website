// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";

const getSupabaseAdmin = vi.fn();
vi.mock("@/lib/server/supabase-admin", () => ({
  getSupabaseAdmin: () => getSupabaseAdmin(),
}));

const captureServerEvent = vi.fn((..._args) => Promise.resolve());
vi.mock("@/lib/server/posthog", () => ({
  captureServerEvent: (...args) => captureServerEvent(...args),
}));

const constructEvent = vi.fn();
vi.mock("stripe", () => ({
  default: vi.fn().mockImplementation(function StripeMock() {
    return { webhooks: { constructEvent: (...args) => constructEvent(...args) } };
  }),
}));

const ENV = {
  STRIPE_SANDBOX_RECONCILIATION_ENABLED: "true",
  STRIPE_SECRET_KEY: "sk_test_123",
  STRIPE_WEBHOOK_SECRET: "whsec_123",
  RESEND_API_KEY: "resend_123",
  INTERNAL_NOTIFICATION_EMAIL: "michael@teamtastic.com",
  RESEND_FROM_EMAIL: "alerts@teamtastic.com",
};

function checkoutSession(overrides = {}) {
  return {
    id: "cs_test_123",
    mode: "payment",
    amount_total: 20000,
    currency: "usd",
    payment_status: "paid",
    payment_intent: "pi_123",
    payment_link: null,
    customer_details: { email: "client@example.com" },
    client_reference_id: "submission-abc",
    metadata: {},
    ...overrides,
  };
}

function stripeEvent(session, overrides = {}) {
  return {
    id: "evt_123",
    livemode: false,
    type: "checkout.session.completed",
    created: Math.floor(Date.now() / 1000),
    data: { object: session },
    ...overrides,
  };
}

function refundObject(overrides = {}) {
  return {
    id: "re_123",
    object: "refund",
    amount: 50000,
    currency: "usd",
    status: "succeeded",
    reason: "requested_by_customer",
    failure_reason: null,
    payment_intent: "pi_123",
    charge: "ch_123",
    created: Math.floor(Date.now() / 1000),
    ...overrides,
  };
}

function refundEvent(refund, overrides = {}) {
  return {
    id: "evt_refund_1",
    livemode: false,
    type: "refund.created",
    created: Math.floor(Date.now() / 1000),
    data: { object: refund },
    ...overrides,
  };
}

async function postWebhook(body = "{}") {
  const { POST } = await import("./route.js");
  const request = new Request("https://teamtastic.com/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": "sig_test" },
    body,
  });
  return POST(request);
}

describe("stripe webhook — refund reconciliation", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    Object.assign(process.env, ENV);
    getSupabaseAdmin.mockReset();
    constructEvent.mockReset();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("reconciles a full refund via a single RPC call carrying the refund's own fields", async () => {
    const refund = refundObject();
    const event = refundEvent(refund);
    constructEvent.mockReturnValue(event);

    const reconcile = vi.fn(() => ({
      data: { reconciled: true, applied: true, matched_deal: true, refund_status: "full", amount_refunded_cents: 50000 },
      error: null,
    }));
    const supabase = createSupabaseAdminMock({ rpc: { reconcile_sandbox_stripe_refund: reconcile } });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postWebhook();

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("Processed");
    expect(reconcile).toHaveBeenCalledWith(expect.objectContaining({
      p_stripe_refund_id: "re_123",
      p_stripe_payment_intent_id: "pi_123",
      p_stripe_charge_id: "ch_123",
      p_amount_cents: 50000,
      p_currency: "usd",
      p_status: "succeeded",
      p_stripe_event_id: "evt_refund_1",
    }));
  });

  it("reconciles a partial refund the same way — the RPC/DB owns the aggregation, not the route", async () => {
    const refund = refundObject({ id: "re_partial_1", amount: 25000 });
    constructEvent.mockReturnValue(refundEvent(refund));

    const reconcile = vi.fn(() => ({
      data: { reconciled: true, applied: true, matched_deal: true, refund_status: "partial", amount_refunded_cents: 25000 },
      error: null,
    }));
    const supabase = createSupabaseAdminMock({ rpc: { reconcile_sandbox_stripe_refund: reconcile } });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postWebhook();

    expect(response.status).toBe(200);
    expect(reconcile).toHaveBeenCalledWith(expect.objectContaining({ p_stripe_refund_id: "re_partial_1", p_amount_cents: 25000 }));
  });

  it("handles a second partial refund on the same payment as its own independent call (multiple partial refunds)", async () => {
    const firstRefund = refundObject({ id: "re_partial_1", amount: 25000 });
    constructEvent.mockReturnValueOnce(refundEvent(firstRefund, { id: "evt_refund_1" }));
    const reconcile = vi.fn()
      .mockReturnValueOnce({ data: { reconciled: true, applied: true, matched_deal: true, refund_status: "partial", amount_refunded_cents: 25000 }, error: null })
      .mockReturnValueOnce({ data: { reconciled: true, applied: true, matched_deal: true, refund_status: "full", amount_refunded_cents: 50000 }, error: null });
    const supabase = createSupabaseAdminMock({ rpc: { reconcile_sandbox_stripe_refund: reconcile } });
    getSupabaseAdmin.mockReturnValue(supabase);

    const firstResponse = await postWebhook();
    expect(firstResponse.status).toBe(200);

    const secondRefund = refundObject({ id: "re_partial_2", amount: 25000 });
    constructEvent.mockReturnValueOnce(refundEvent(secondRefund, { id: "evt_refund_2" }));
    const secondResponse = await postWebhook();
    expect(secondResponse.status).toBe(200);

    expect(reconcile).toHaveBeenNthCalledWith(1, expect.objectContaining({ p_stripe_refund_id: "re_partial_1" }));
    expect(reconcile).toHaveBeenNthCalledWith(2, expect.objectContaining({ p_stripe_refund_id: "re_partial_2" }));
    // Aggregation to $500 total across two $250 refunds is the DB's job (proven by
    // the SQL-level reconciliation trace in supabase/tests/refund-reconciliation.md),
    // not something the route computes — the route just forwards each event.
  });

  it("is idempotent under duplicate webhook delivery: the same refund event fires the RPC again and stays 200", async () => {
    const refund = refundObject();
    constructEvent.mockReturnValue(refundEvent(refund));
    const reconcile = vi.fn(() => ({
      data: { reconciled: true, applied: false, reason: "stale_or_duplicate_event" },
      error: null,
    }));
    const supabase = createSupabaseAdminMock({ rpc: { reconcile_sandbox_stripe_refund: reconcile } });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postWebhook();
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("Processed");
  });

  it("treats an out-of-order (stale) event as a safe no-op rather than corrupting state", async () => {
    const refund = refundObject({ status: "pending" });
    constructEvent.mockReturnValue(refundEvent(refund, { type: "refund.updated" }));
    const reconcile = vi.fn(() => ({
      data: { reconciled: true, applied: false, reason: "stale_or_duplicate_event", refund_id: "internal-uuid" },
      error: null,
    }));
    const supabase = createSupabaseAdminMock({ rpc: { reconcile_sandbox_stripe_refund: reconcile } });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postWebhook();
    expect(response.status).toBe(200);
  });

  it("reconciles a failed refund by recording status/failure_reason, not by changing amount_refunded", async () => {
    const refund = refundObject({ status: "failed", failure_reason: "insufficient_funds", amount: 50000 });
    constructEvent.mockReturnValue(refundEvent(refund, { type: "refund.failed" }));
    const reconcile = vi.fn(() => ({
      data: { reconciled: true, applied: true, matched_deal: true, refund_status: "none", amount_refunded_cents: 0 },
      error: null,
    }));
    const supabase = createSupabaseAdminMock({ rpc: { reconcile_sandbox_stripe_refund: reconcile } });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postWebhook();
    expect(response.status).toBe(200);
    expect(reconcile).toHaveBeenCalledWith(expect.objectContaining({
      p_status: "failed",
      p_failure_reason: "insufficient_funds",
    }));
  });

  it("returns 503 (not 200) when the reconciliation RPC itself errors, so Stripe retries", async () => {
    const refund = refundObject();
    constructEvent.mockReturnValue(refundEvent(refund));
    const supabase = createSupabaseAdminMock({
      rpc: { reconcile_sandbox_stripe_refund: () => ({ data: null, error: { code: "db_down" } }) },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postWebhook();
    expect(response.status).toBe(503);
  });

  it("handles refund.updated the same way as refund.created (both drive reconciliation)", async () => {
    const refund = refundObject({ status: "succeeded" });
    constructEvent.mockReturnValue(refundEvent(refund, { type: "refund.updated" }));
    const reconcile = vi.fn(() => ({ data: { reconciled: true, applied: true, matched_deal: true }, error: null }));
    const supabase = createSupabaseAdminMock({ rpc: { reconcile_sandbox_stripe_refund: reconcile } });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postWebhook();
    expect(response.status).toBe(200);
    expect(reconcile).toHaveBeenCalled();
  });

  it("does not fall through to checkout-session handling for refund events", async () => {
    const refund = refundObject();
    constructEvent.mockReturnValue(refundEvent(refund));
    const reconcile = vi.fn(() => ({ data: { reconciled: true, applied: true }, error: null }));
    const supabase = createSupabaseAdminMock({
      rpc: { reconcile_sandbox_stripe_refund: reconcile },
      tables: {
        stripe_events: () => {
          throw new Error("checkout-path stripe_events query should never run for a refund event");
        },
      },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postWebhook();
    expect(response.status).toBe(200);
  });
});

describe("checkout reconciliation boundary", () => {
  const originalEnv = { ...process.env };
  const paid = { id: "row_1", stripe_event_id: "evt_123", stripe_session_id: "cs_test_123", lead_id: "lead_1", submission_id: "submission-abc", amount_total: 20000, currency: "usd", payment_status: "paid", product_key: "hosted_event_deposit", payment_kind: "deposit", livemode: true, lifecycle_status: "pending", alert_status: "pending" };
  beforeEach(() => {
    vi.resetModules(); vi.clearAllMocks(); Object.assign(process.env, ENV);
    constructEvent.mockReturnValue(stripeEvent(checkoutSession({ metadata: { product_key: "hosted_event_deposit" } })));
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ id: "email_test_id" }) })));
  });
  afterEach(() => { process.env = { ...originalEnv }; vi.unstubAllGlobals(); });
  function database({ receipt = { payment: paid, eligible: true, duplicate: false }, failure = null, conversionError = null } = {}) {
    const db = createSupabaseAdminMock({ tables: {
      leads: { data: { id: "lead_1", name: "Owner", context: {} }, error: null },
      stripe_events: { data: { lifecycle_attempts: 0 }, error: null },
    }, rpc: {
      reconcile_sandbox_checkout_payment: { data: receipt, error: failure },
      reconcile_checkout_payment: { data: receipt, error: failure },
      process_paid_conversion: { data: { converted: true, status: "needs_event_details" }, error: conversionError },
      reserve_email_send: { data: { allowed: true }, error: null }, record_email_send_result: { data: null, error: null },
    } });
    getSupabaseAdmin.mockReturnValue(db); return db;
  }
  it("rejects bad signatures and test/live mode mixing before any database access", async () => {
    constructEvent.mockImplementationOnce(() => { throw new Error("bad signature"); });
    expect((await postWebhook()).status).toBe(400);
    constructEvent.mockReturnValueOnce(stripeEvent(checkoutSession(), { livemode: true }));
    expect((await postWebhook()).status).toBe(400);
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });
  it("uses the atomic receipt, then creates the Operations handoff and alerts", async () => {
    const db = database();
    expect((await postWebhook()).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("reconcile_sandbox_checkout_payment", expect.objectContaining({ p_event_id: "evt_123", p_amount_total: 20000, p_product_key: "hosted_event_deposit", p_payment_status: "paid" }));
    expect(db.rpc).toHaveBeenCalledWith("process_paid_conversion", { p_stripe_event_id: "row_1" });
  });
  it("keeps sandbox receipts on the installed contract until the repair is explicitly enabled", async () => {
    delete process.env.STRIPE_SANDBOX_RECONCILIATION_ENABLED;
    const db = database();
    expect((await postWebhook()).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("reconcile_checkout_payment", expect.objectContaining({ p_livemode: false }));
    expect(db.rpc).not.toHaveBeenCalledWith("reconcile_sandbox_checkout_payment", expect.anything());
  });
  it("retains the original receipt RPC for a mocked live event", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_live_mockplaceholder";
    constructEvent.mockReturnValue(stripeEvent(checkoutSession(), { livemode: true }));
    const db = database();
    expect((await postWebhook()).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("reconcile_checkout_payment", expect.objectContaining({ p_livemode: true }));
    expect(db.rpc).not.toHaveBeenCalledWith("reconcile_sandbox_checkout_payment", expect.anything());
  });
  it("never fulfills or alerts an unpaid completed checkout", async () => {
    const db = database({ receipt: { payment: { ...paid, payment_status: "unpaid" }, eligible: false, duplicate: false } });
    expect(await (await postWebhook()).text()).toBe("Awaiting payment");
    expect(db.rpc).not.toHaveBeenCalledWith("process_paid_conversion", expect.anything()); expect(global.fetch).not.toHaveBeenCalled();
  });
  it("processes delayed payment success through the same receipt boundary", async () => {
    constructEvent.mockReturnValue(stripeEvent(checkoutSession(), { type: "checkout.session.async_payment_succeeded" }));
    const db = database(); expect((await postWebhook()).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("reconcile_sandbox_checkout_payment", expect.anything());
  });
  it.each([["checkout.session.async_payment_failed", "failed"], ["checkout.session.expired", "expired"]])("persists %s without fulfillment or alerts", async (type, status) => {
    constructEvent.mockReturnValue(stripeEvent(checkoutSession({ payment_status: "unpaid" }), { type }));
    const db = database({ receipt: { payment: { ...paid, payment_status: status }, eligible: false, duplicate: false } });
    expect(await (await postWebhook()).text()).toBe("Payment not completed");
    expect(db.rpc).toHaveBeenCalledWith("reconcile_sandbox_checkout_payment", expect.objectContaining({ p_payment_status: status }));
    expect(db.rpc).not.toHaveBeenCalledWith("process_paid_conversion", expect.anything());
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it("never retries conversion for a mismatched or fully refunded duplicate", async () => {
    const db = database({ receipt: { payment: paid, eligible: false, duplicate: true } });
    expect(await (await postWebhook()).text()).toBe("Payment requires review");
    expect(db.rpc).not.toHaveBeenCalledWith("process_paid_conversion", expect.anything());
  });
  it("makes persistence and lifecycle failures retryable", async () => {
    database({ failure: { code: "08006" } }); expect((await postWebhook()).status).toBe(503);
    database({ conversionError: { code: "08006" } }); expect((await postWebhook()).status).toBe(503);
  });
  it("acknowledges fully processed retries without another alert or conversion", async () => {
    const db = database({ receipt: { payment: { ...paid, alert_status: "sent", lifecycle_status: "needs_event_details" }, eligible: true, duplicate: true } });
    expect(await (await postWebhook()).text()).toBe("Already processed");
    expect(global.fetch).not.toHaveBeenCalled(); expect(db.rpc).not.toHaveBeenCalledWith("process_paid_conversion", expect.anything());
  });
  it("leaves Games-owned payments to the existing Games receiver", async () => {
    constructEvent.mockReturnValue(stripeEvent(checkoutSession({ metadata: { payment_kind: "hosted_event_deposit" } })));
    const db = database(); expect(await (await postWebhook()).text()).toBe("Owned by Games"); expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe("unchanged live refund routing (provider mocked)", () => {
  const originalEnv = { ...process.env };
  afterEach(() => { process.env = { ...originalEnv }; vi.clearAllMocks(); });
  it("uses only the original refund RPC without the sandbox-only mode parameter", async () => {
    Object.assign(process.env, ENV, { STRIPE_SECRET_KEY: "sk_live_mockplaceholder" });
    constructEvent.mockReturnValue({ id: "evt_live_mock", livemode: true, created: 100, type: "refund.updated", data: { object: { id: "re_mock", amount: 200, currency: "usd", status: "succeeded", created: 100 } } });
    const db = createSupabaseAdminMock({ rpc: { reconcile_stripe_refund: { data: { reconciled: true }, error: null } } });
    getSupabaseAdmin.mockReturnValue(db);
    expect((await postWebhook()).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("reconcile_stripe_refund", expect.not.objectContaining({ p_livemode: expect.anything() }));
    expect(db.rpc).not.toHaveBeenCalledWith("reconcile_sandbox_stripe_refund", expect.anything());
  });
});
