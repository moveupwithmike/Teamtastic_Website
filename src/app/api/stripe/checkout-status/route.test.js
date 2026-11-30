// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const retrieve = vi.fn(), limited = vi.fn();
vi.mock("stripe", () => ({ default: vi.fn().mockImplementation(function StripeMock() { return { checkout: { sessions: { retrieve } } }; }) }));
vi.mock("@/lib/server/rate-limit", () => ({ hashKey: (...x) => x.join(":"), rateLimited: (...x) => limited(...x), RATE_LIMIT_TIERS: { frequent: {} } }));
const env = { ...process.env };
const session = (overrides = {}) => ({ id: "cs_test_valid", mode: "payment", livemode: false, status: "complete", payment_status: "paid", amount_total: 20000, currency: "usd", metadata: { product_key: "hosted_event_deposit" }, customer_details: { email: "private@example.invalid" }, payment_intent: { latest_charge: { amount_refunded: 5000, billing_details: { name: "Private customer" } } }, ...overrides });
const call = async (id = "cs_test_valid") => (await import("./route")).GET(new Request(`https://example.invalid/api/stripe/checkout-status?session_id=${encodeURIComponent(id)}`));
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); process.env.STRIPE_SECRET_KEY = "sk_test_qa"; limited.mockReturnValue(false); retrieve.mockResolvedValue(session()); });
afterEach(() => { process.env = { ...env }; });
describe("read-only payment return status", () => {
  it("returns verified partial-refund state with no customer or payment secrets", async () => {
    const response = await call(); const body = await response.json();
    expect(body).toMatchObject({ status: "partially_refunded", amount: 20000, refunded: 5000, sandbox: true });
    expect(JSON.stringify(body)).not.toMatch(/private|payment_intent|client_secret|metadata|customer/);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it.each(["", "cs_live_forbidden", "https://evil.invalid", "cs_test_../keys"])('rejects invalid or other-mode session "%s" before provider access', async id => { expect((await call(id)).status).toBe(400); expect(retrieve).not.toHaveBeenCalled(); });
  it("never trusts an unverified success query", async () => { retrieve.mockResolvedValue(session({ payment_status: "unpaid", payment_intent: { status: "processing" } })); expect((await (await call()).json()).status).toBe("pending"); });
  it("fails closed on wrong-mode and game-owned payments", async () => {
    retrieve.mockResolvedValueOnce(session({ livemode: true })); expect((await call()).status).toBe(400);
    retrieve.mockResolvedValueOnce(session({ metadata: { payment_kind: "host_upgrade" } })); expect((await call()).status).toBe(404);
  });
  it("returns retryable errors without exposing provider details", async () => { retrieve.mockRejectedValue(new Error("sk_private_fake provider detail")); const r = await call(); expect(r.status).toBe(503); expect(await r.text()).not.toContain("sk_private"); });
  it("reports missing sessions and rate limits", async () => {
    retrieve.mockRejectedValueOnce({ code: "resource_missing" }); expect((await call()).status).toBe(404);
    limited.mockReturnValue(true); expect((await call()).status).toBe(429);
  });
  it("offers an existing open secure checkout only", async () => { retrieve.mockResolvedValue(session({ status: "open", payment_status: "unpaid", url: "https://checkout.stripe.com/pay/test", payment_intent: null })); expect((await (await call()).json()).checkoutUrl).toBe("https://checkout.stripe.com/pay/test"); });
});
