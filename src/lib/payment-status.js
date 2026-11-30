export function checkoutPaymentState(session) {
  const intent = typeof session.payment_intent === "object" ? session.payment_intent : null;
  const charge = typeof intent?.latest_charge === "object" ? intent.latest_charge : null;
  const amount = session.amount_total || 0;
  const refunded = Math.min(amount, charge?.amount_refunded || 0);
  let status = "awaiting_checkout";
  if (session.payment_status === "paid") status = refunded >= amount && amount > 0 ? "refunded" : refunded > 0 ? "partially_refunded" : "paid";
  else if (session.status === "expired") status = "expired";
  else if (["requires_payment_method", "canceled"].includes(intent?.status)) status = "failed";
  else if (intent?.status === "requires_action") status = "action_required";
  else if (intent?.status === "processing" || session.status === "complete") status = "pending";
  return { status, amount, refunded, currency: session.currency, sandbox: session.livemode === false };
}

export function paymentReturnPath(sessionId) {
  return `/payment/return?session_id=${encodeURIComponent(sessionId)}`;
}

export function safeCheckoutUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "checkout.stripe.com" ? url.href : null;
  } catch { return null; }
}

export function safeVerificationUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["payments.stripe.com", "verify.stripe.com"].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}
