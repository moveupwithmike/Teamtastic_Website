"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const messages = {
  checking: ["Checking your payment", "Please wait while we verify the payment status securely with Stripe."],
  paid: ["Payment received", "Your payment is recorded. Teamtastic will confirm your event details and availability separately."],
  pending: ["Your payment is processing", "Your payment has not been confirmed yet. Please do not pay again while it is processing. You can return later to check this page."],
  action_required: ["Your payment needs one more step", "Complete Stripe’s verification step below before this payment can finish. Please do not submit another payment while verification is outstanding."],
  failed: ["Your payment was not completed", "Stripe could not complete this payment. If secure checkout is still available below, you can retry there. Otherwise, contact Teamtastic for a refreshed payment link."],
  awaiting_checkout: ["Checkout is not complete", "Your payment has not been confirmed. You can return to secure checkout below."],
  expired: ["This checkout has expired", "Please return to your quote or contact Teamtastic for a refreshed payment link. This page has not taken another payment."],
  refunded: ["Payment refunded", "Stripe reports that this payment has been fully refunded. Your bank determines when the refund appears. Any event changes still need confirmation with Teamtastic."],
  partially_refunded: ["Payment partly refunded", "Stripe reports a partial refund. Your bank determines when it appears. Contact Teamtastic if you need to confirm the remaining balance or event details."],
  cancelled: ["Checkout closed", "You left checkout. Closing checkout does not reverse a payment that was already submitted. If you paid, check your client portal or contact Teamtastic before trying again."],
  missing: ["We need your payment reference", "Open the return link from your secure checkout, or contact Teamtastic to check your payment. A success message in a URL is not payment confirmation."],
  error: ["We could not verify your payment yet", "Please check again below. Do not make another payment just because this page could not load the status."],
};

/** @typedef {{status:string,amount?:number,refunded?:number,currency?:string,sandbox?:boolean,checkoutUrl?:string|null,verificationUrl?:string|null}} PaymentReturnState */

export default function PaymentReturn({ sessionId, cancelled = false }) {
  const [state, setState] = useState(/** @type {PaymentReturnState} */ ({ status: sessionId ? "checking" : cancelled ? "cancelled" : "missing" }));
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!sessionId) return;
    let stopped = false;
    let timer;
    let attempt = 0;
    const controller = new AbortController();
    async function load() {
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`/api/stripe/checkout-status?session_id=${encodeURIComponent(sessionId)}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("status_unavailable");
        const result = await response.json();
        if (!messages[result.status]) throw new Error("unknown_status");
        if (stopped) return;
        setState(result);
        if (result.status === "pending" && ++attempt < 5) timer = setTimeout(load, 3000);
      } catch { if (!stopped) setState({ status: "error" }); }
      finally { clearTimeout(timeout); }
    }
    load();
    return () => { stopped = true; clearTimeout(timer); controller.abort(); };
  }, [sessionId, refresh]);
  const [title, description] = messages[state.status] || messages.error;
  const money = (value) => new Intl.NumberFormat("en-US", { style: "currency", currency: state.currency || "usd" }).format(value / 100);
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-20">
      <section className="rounded-3xl border border-white/15 bg-brand-card p-8 shadow-xl" aria-labelledby="payment-title">
        <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-purple-300">Teamtastic payment status</p>
        <div role="status" aria-live="polite">
          <h1 id="payment-title" className="text-3xl font-bold text-white">{title}</h1>
          <p className="mt-4 leading-relaxed text-zinc-200">{description}</p>
        </div>
        {state.sandbox && <p className="mt-5 rounded-lg border border-amber-300/50 bg-amber-900/20 p-3 text-amber-200">Sandbox test — no real money.</p>}
        {state.amount > 0 && <p className="mt-5 text-zinc-100">Payment amount: {money(state.amount)}{state.refunded > 0 ? ` · Refunded: ${money(state.refunded)}` : ""}</p>}
        <div className="mt-8 flex flex-wrap gap-4">
          {state.verificationUrl && state.status === "action_required" && <a href={state.verificationUrl} className="rounded-xl bg-purple-700 px-5 py-3 font-semibold text-white hover:bg-purple-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Verify securely with Stripe</a>}
          {state.checkoutUrl && ["awaiting_checkout", "failed", "action_required"].includes(state.status) && <a href={state.checkoutUrl} className="rounded-xl bg-purple-700 px-5 py-3 font-semibold text-white hover:bg-purple-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Return to secure checkout</a>}
          {sessionId && state.status !== "checking" && <button type="button" onClick={() => { setState({ status: "checking" }); setRefresh((v) => v + 1); }} className="rounded-xl border border-zinc-300 px-5 py-3 font-semibold text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Check status again</button>}
          <Link href="/" className="rounded-xl border border-zinc-500 px-5 py-3 text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Back to Teamtastic</Link>
        </div>
        <p className="mt-7 text-sm text-zinc-300">Need help? <a href="mailto:info@teamtastic.events" className="underline underline-offset-4">Contact Teamtastic</a>.</p>
      </section>
    </main>
  );
}
