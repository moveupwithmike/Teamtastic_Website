import { describe, expect, it } from "vitest";
import { checkoutPaymentState, safeCheckoutUrl } from "./payment-status";
const session = (overrides = {}) => ({ status: "complete", payment_status: "paid", amount_total: 20000, currency: "usd", livemode: false, ...overrides });
describe("verified payment states", () => {
  it.each([[0,"paid"],[5000,"partially_refunded"],[20000,"refunded"]])("reports %s refunded cents as %s", (refunded,status) => expect(checkoutPaymentState(session({ payment_intent: { latest_charge: { amount_refunded: refunded } } })).status).toBe(status));
  it("does not call a completed unpaid checkout paid", () => expect(checkoutPaymentState(session({ payment_status: "unpaid", payment_intent: { status: "processing" } })).status).toBe("pending"));
  it("distinguishes required verification from bank processing", () => expect(checkoutPaymentState(session({payment_status:"unpaid",payment_intent:{status:"requires_action"}})).status).toBe("action_required"));
  it("recognizes delayed failure, expiry and an open retry", () => {
    expect(checkoutPaymentState(session({ payment_status: "unpaid", payment_intent: { status: "requires_payment_method" } })).status).toBe("failed");
    expect(checkoutPaymentState(session({ payment_status: "unpaid", status: "expired" })).status).toBe("expired");
    expect(checkoutPaymentState(session({ payment_status: "unpaid", status: "open" })).status).toBe("awaiting_checkout");
  });
  it.each(["javascript:alert(1)","https://checkout.stripe.com.evil.invalid/pay","https://other.invalid/pay",null])("rejects an unsafe checkout URL: %s", value => expect(safeCheckoutUrl(value)).toBeNull());
});
