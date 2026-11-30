# Published Website payment fixes and sandbox repair

PR #23 is merged as `53060d0af17f22c3c06ff9d91b0783dc0309aba0`; Vercel production deployment `dpl_Eav9AGyLLhi8MtSRSuxas2uPweg3` is Ready. Return pages, legacy return redirects and invalid-reference/signature rejection were checked on the public Website without any production Stripe API request. Sandbox payment status was checked on a branch-specific protected Preview using only the Teamtastic sandbox key.

The original proposed replacement of shared payment functions was not applied. After explicit owner approval, migration `20261130190819_isolate_website_sandbox_payment_outcomes` installed two **additional** service-only sandbox functions. They require false mode; checkout also requires a test-session reference and a labelled QA request. They reject existing non-sandbox receipts. The original two production functions and their privileges are unchanged. Both added function bodies exactly match source.

`STRIPE_SANDBOX_RECONCILIATION_ENABLED` is true only for the sandbox branch Preview. With it unset, the Website retains the installed original RPC contract. Even with it true, live-mode events retain the original RPC. Production variable metadata is unchanged. The Preview sender is disabled, and all shared operating controls retain their original fingerprints.

Evidence:

- `hosted-provider-replay.json`: seven actual Stripe-signed historical test deliveries, forwarded byte-for-byte through a temporary CLI listener to authenticated Preview HTTP. Duplicate Checkout left one receipt. Two successful refunds total $200; a third test refund changed from success to failed and stayed failed after the old event was replayed. No new provider charge or refund was requested.
- `hosted-release-proof.json`: saved receipt/refunds, zero commercial ledger/conversion/booking and two suppressed notices with zero attempts. Original and sandbox function authority/fingerprints are included.
- `sandbox-installed-rehearsal.*`: 15 actual installed-function tests inside rollback. `sandbox-rollback-rehearsal.*`: four assertions after temporarily dropping only the sandbox functions, then rolling back to restore them. Original functions unchanged.
- `installed-sandbox-source-proof.*`: exact source equality, security-invoker behavior, client/anonymous denial and server access.
- `hosted-preview-read-checks.json`, `hosted-final-http.json`: hosted refund/expired states, paid retry/no duplicate Checkout and rejection of malformed references, invalid/tampered signatures and opposite mode.
- `production-safe-http-checks.json`: public Website return/redirect/rejection checks; none reaches a production Stripe API or payment write.
- `security-advisor-summary.json`: 790 existing shared advisory entries; no findings match either new function. This is not whole-system security clearance.

Limits: automatic hosted sandbox delivery is not configured; the temporary listener/proxy has stopped. Full failed-bank Website browser checkout and the final full-refund browser reload retain earlier limitations. Real-money operation is unchanged and not certified. Gameplay, game server and Host dashboard were not changed.

The new disposable replay fixture was removed after fresh explicit owner approval: one QA lead/contact, one request/receipt, three refund records, two tasks and two suppressed notices. Independent readback confirms zero scoped rows. See `release-cleanup-verification.json`. `proposed-release-cleanup.sql` is the exact executed cleanup; immutable audit and Stripe sandbox history are retained.
