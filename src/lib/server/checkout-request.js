import { hashKey } from "@/lib/server/rate-limit";
import { checkoutPaymentState, paymentReturnPath, safeCheckoutUrl } from "@/lib/payment-status";

export class CheckoutRequestError extends Error {
  constructor(code, status = 503) { super(code); this.code = code; this.status = status; }
}

// Fingerprints are unique across *all* request statuses. Keep each settled or
// expired contract intact; derive a deterministic child for a genuine retry.
export async function resolveInquiryPaymentRequest(db, stripe, baseFingerprint, values) {
  let fingerprint = baseFingerprint;
  let retryOf = null;
  for (let depth = 0; depth < 8; depth++) {
    const { data: row, error } = await db.from("payment_requests")
      .select("id,stripe_checkout_session_id,status,expires_at").eq("fingerprint", fingerprint).maybeSingle();
    if (error) throw new CheckoutRequestError("payment_lookup_unavailable");
    if (!row) {
      const inserted = await db.from("payment_requests").insert({ ...values, fingerprint,
        pricing_inputs: { ...values.pricing_inputs, ...(retryOf ? { retry_of_request_id: retryOf } : {}) },
      }).select("id,stripe_checkout_session_id,status").single();
      if (inserted.error?.code === "23505") continue;
      if (inserted.error || !inserted.data?.id) throw new CheckoutRequestError("payment_request_failed");
      return { paymentRequest: inserted.data };
    }
    if (["cancelled", "mismatch"].includes(row.status)) throw new CheckoutRequestError("payment_request_needs_review", 409);
    if (row.status === "paid") {
      if (!row.stripe_checkout_session_id) throw new CheckoutRequestError("payment_record_incomplete");
      return { url: paymentReturnPath(row.stripe_checkout_session_id) };
    }
    const expires = Date.parse(row.expires_at);
    if (!Number.isFinite(expires)) throw new CheckoutRequestError("payment_record_incomplete");
    let expired = row.status === "expired" || expires <= Date.now();
    if (row.stripe_checkout_session_id) {
      const session = await stripe.checkout.sessions.retrieve(row.stripe_checkout_session_id, { expand: ["payment_intent.latest_charge"] });
      const state = checkoutPaymentState(session);
      if (["paid", "pending", "action_required", "refunded", "partially_refunded"].includes(state.status)) return { url: paymentReturnPath(session.id) };
      if (session.status === "open") {
        if (expired) throw new CheckoutRequestError("payment_request_expired", 410);
        const url = safeCheckoutUrl(session.url);
        if (!url) throw new CheckoutRequestError("checkout_provider_response_unavailable");
        return { url };
      }
      if (session.status !== "expired" && state.status !== "failed") throw new CheckoutRequestError("checkout_state_unavailable");
      expired = true;
    }
    if (!expired) return { paymentRequest: row };
    if (row.status !== "expired") {
      const saved = await db.from("payment_requests").update({ status: "expired", updated_at: new Date().toISOString() })
        .eq("id", row.id).in("status", ["active", "checkout_created"]).select("id").single();
      if (saved.error || !saved.data) throw new CheckoutRequestError("checkout_state_changed");
    }
    retryOf = row.id;
    fingerprint = hashKey(`${baseFingerprint}:retry:${row.id}`);
  }
  throw new CheckoutRequestError("checkout_retry_limit", 409);
}
