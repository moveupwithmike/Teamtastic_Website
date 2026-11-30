// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
const getSupabaseAdmin = vi.fn(), sessionsCreate = vi.fn(), sessionsRetrieve = vi.fn();
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => getSupabaseAdmin() }));
vi.mock("@/lib/server/rate-limit", () => ({ hashKey: (value) => `hash:${value}` }));
vi.mock("stripe", () => ({ default: vi.fn().mockImplementation(function StripeMock() { return { checkout: { sessions: { create: (...args) => sessionsCreate(...args), retrieve: (...args) => sessionsRetrieve(...args) } } }; }) }));
const token = "a".repeat(32);
const call = async (value = token) => (await import("./route")).GET(new Request(`https://teamtastic.com/api/stripe/proposal-checkout?token=${value}`));

describe("proposal checkout", () => {
  beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); process.env.STRIPE_SECRET_KEY = "sk_test"; process.env.NEXT_PUBLIC_SITE_URL = "https://teamtastic.com/"; });
  it("rejects missing configuration and invalid tokens", async () => {
    delete process.env.STRIPE_SECRET_KEY;
    expect((await call()).status).toBe(503);
    process.env.STRIPE_SECRET_KEY = "sk_test";
    expect((await call("short")).status).toBe(400);
  });
  it("returns 404 and 410 for missing or expired requests", async () => {
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { payment_requests: { data: null, error: null } } }));
    expect((await call()).status).toBe(404);
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { payment_requests: { data: { status: "active", expires_at: "2020-01-01", proposals: {} }, error: null } } }));
    expect((await call()).status).toBe(410);
  });
  it("creates an idempotent Checkout Session and redirects", async () => {
    const payment = { id: "pr_1", status: "active", expires_at: "2099-01-01", currency: "usd", amount_due_now_cents: 20000, payment_kind: "deposit", pricing_version: "v1", deal_id: null, proposals: { id: "p_1", recipient_email: "buyer@example.com", package_name: "Hosted Event", status: "sent" } };
    const db = createSupabaseAdminMock({ tables: { payment_requests: ({ calls }) => calls.some(c => c.method === "update") ? { data: {id:payment.id}, error: null } : { data: payment, error: null } } });
    getSupabaseAdmin.mockReturnValue(db); sessionsCreate.mockResolvedValue({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" });
    const response = await call();
    expect(response.status).toBe(303);
    expect(sessionsCreate).toHaveBeenCalledWith(expect.objectContaining({ mode: "payment", customer_email: "buyer@example.com" }), { idempotencyKey: "payment-request/pr_1" });
  });
  it("reuses an open existing checkout and rejects an expired session", async () => {
    const payment = { id: "pr_1", status: "checkout_created", stripe_checkout_session_id: "cs_existing", expires_at: "2099-01-01", proposals: { status: "sent" } };
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { payment_requests: { data: payment, error: null } } }));
    sessionsRetrieve.mockResolvedValueOnce({ status: "open", url: "https://checkout.stripe.com/existing" });
    expect((await call()).status).toBe(303); expect(sessionsCreate).not.toHaveBeenCalled();
    sessionsRetrieve.mockResolvedValueOnce({ status: "expired" }); expect((await call()).status).toBe(410);
  });
  it.each(["processing", "requires_action"])("routes a %s payment to status without creating another payable checkout", async status => {
    const payment = { id: "pr_1", status: "checkout_created", stripe_checkout_session_id: "cs_test_existing", expires_at: "2099-01-01", proposals: { status: "sent" } };
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { payment_requests: { data: payment, error: null } } }));
    sessionsRetrieve.mockResolvedValue({ id: "cs_test_existing", status: "complete", payment_status: "unpaid", payment_intent: { status } });
    const response = await call();
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://teamtastic.com/payment/return?session_id=cs_test_existing");
    expect(sessionsCreate).not.toHaveBeenCalled();
  });
  it("keeps an already-paid expired quote read-only", async () => {
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { payment_requests: { data: { status: "paid", stripe_checkout_session_id: "cs_test_paid", expires_at: "2000-01-01" }, error: null } } }));
    const response = await call();
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("/payment/return?session_id=cs_test_paid");
    expect(sessionsCreate).not.toHaveBeenCalled(); expect(sessionsRetrieve).not.toHaveBeenCalled();
  });
  it("returns a retryable safe error when Stripe fails", async () => {
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { payment_requests: { data: { status: "active", expires_at: "2099-01-01", proposals: { status: "sent" } }, error: null } } }));
    sessionsCreate.mockRejectedValue(new Error("provider private details"));
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private details");
  });
  it("fails closed on a payment lookup error", async () => {
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { payment_requests: { data: null, error: { code: "08006" } } } }));
    expect((await call()).status).toBe(503); expect(sessionsCreate).not.toHaveBeenCalled();
  });
  it("does not expose a checkout until its session link is saved", async () => {
    const payment = { id: "pr_1", status: "active", expires_at: "2099-01-01", currency: "usd", amount_due_now_cents: 20000, proposals: { id: "p_1", status: "sent", recipient_email: "buyer@example.com", package_name: "Hosted Event" } };
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { payment_requests: ({ calls }) => calls.some(c => c.method === "update") ? { data: null, error: { code: "08006" } } : { data: payment, error: null } } }));
    sessionsCreate.mockResolvedValue({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" });
    expect((await call()).status).toBe(503);
  });

});

describe('checkout handoff receipts',()=>{
 beforeEach(()=>{vi.resetModules();vi.clearAllMocks();process.env.STRIPE_SECRET_KEY='sk_test_qa';});
 it.each(['missing_expiry','invalid_expiry','missing_link_receipt'])('does not expose checkout for %s',async mode=>{
  const p={id:'pr',status:'active',expires_at:mode==='missing_expiry'?null:mode==='invalid_expiry'?'bad':'2099-12-01',currency:'usd',amount_due_now_cents:100000,proposals:{id:'q',status:'sent',recipient_email:'qa@example.invalid',package_name:'QA'}};
  getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({tables:{payment_requests:({calls})=>calls.some(c=>c.method==='update')?{data:null,error:null}:{data:p,error:null}}}));
  sessionsCreate.mockResolvedValue({id:'cs_qa',url:'https://checkout.stripe.com/qa'});
  expect([410,503]).toContain((await call()).status);
  if(mode!=='missing_link_receipt')expect(sessionsCreate).not.toHaveBeenCalled();
 });
});
