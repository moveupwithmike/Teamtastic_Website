# Isolated stop-before-send assessment — PARTIAL, sending beta NO-GO

The owner authorized local fictional-contact testing, confirmed-issue fixes and status updates, with a report before publishing. Base main: aa0cd571db003ace4565f7d233cac2ceba349ef1. No production connection, push, merge, PR, deployment or activation.

## Confirmed original problem

Nine original-source checks reproduced three failures: reply, opt-out and hard bounce committed after quota reservation each still reached the fake sender once and could be recorded as sent. Stops before claim and before reservation already blocked delivery. Exact original email/marketing helpers are archived byte-identically from main, SHA-pinned and exercised again by --baseline; existing SQL functions are extracted verbatim with their hashes. Baseline replay passes its assertions because the expected failures are explicitly reproduced, not because the original behavior was safe.

## Local mitigation

Two existing Edge helper files changed. Cold prospecting uses a final server-only prepare_marketing_email_handoff RPC immediately before fake/provider transport. It checks the actual message snapshot, active source approval/identity/classification, controls, inbound messages, suppression and sequence state. The new SQL function is a review artifact under devtools, NOT an auto-discovered migration and NOT installed in production. It uses invoker permissions, empty search_path and server-only EXECUTE. A one-time attempt-row lock marks the handoff as uncertain until authoritative acceptance can be recorded. Missing/malformed/lost/duplicate authorization evidence never permits automatic resend. Explicit verified no-handoff denials can block safely. Direct prospecting transport without its guard fails closed. Other message types retain existing behavior.

## What is still broken / not guaranteed

**Strict cancellation before physical provider invocation is NOT solved.** A deterministic reply committed after the final authorization transaction, before the actual fake transport call, still allowed one call. The test preserves that observation; it is a FAIL/OPEN requirement, not acceptance of that guarantee. The attempt-row lock serializes competing handoff claims; it does not serialize every reply/suppression writer with the later HTTP call. PostgreSQL cannot make this database transaction atomic with that HTTP operation. A narrower last check reduces the window but does not eliminate it. See REQUIREMENTS.json. After fake transport was already in flight, opt-out persisted, stopped the sequence and prevented retry; no recall capability is claimed.

The cancellation finding and all five original production findings remain OPEN. The seven deferrals remain OPEN. Recommendation: PARTIAL verified local mitigation, NO-GO for live sending/50-prospect nurture activation. Next scope should explicitly address the authorization-to-HTTP cancellation boundary, durable handoff/receipt evidence and owner-visible in-flight limits before broader dispatch coordination. Do not publish this as a complete cancellation fix.

## Verification and limits

- 25 isolated checks completed, including successful exact-once delivery, stops at three stages, nine approval/identity/control/sequence mutations, two workers racing, lost/duplicate authorization holds, the explicit unresolved window, in-flight opt-out and server-only function permissions.
- 357 full Edge regression tests pass with the frozen lock, cached dependencies and no runtime network permission. Eight focused handoff contract tests pass; scoped lint passes.
- The fake transport is an in-memory counter returning fictional receipts. External fetch throws. All contacts use example.invalid and labelled QA data. Fixture production-classification/enable flags exercise the positive branch solely in the private database; real operating controls are never read or touched. Fictional controls are restored OFF and each token-owned cluster is verified removed.
- Real PostgreSQL and exact existing begin/settle/finalize/reserve/claim/inbound-trigger functions are used, alongside representative minimal fixture tables. This is NOT exact hosted schema/policy/trigger parity, a hosted route/API test, or provider delivery proof. No direct SQL TRUNCATE is run outside this independent fictional database.
- Original fixture/setup failures remain: missing final-semicolon extractor support, an omitted private bookings dependency, and a private paused flag not reset between cases. These were corrected without weakening assertions. The first candidate also failed the already-authorized handoff unit scenario; explicit no_handoff evidence corrected the unsafe retry classification. Final results supersede none of these historical observations silently.
- Resource-aware stages ran separately: final SQL 39.166 seconds, pinned baseline replay 11.031 seconds, full Edge regression 4.124 seconds. Resource receipts retained. No unrelated Website/game builds were run; Edge-only changes are type-checked by Deno tests. Node's native TypeScript module-format warning is retained, not fixed by a package-type change.

Guard and crons are byte-identical. Stripe simulated; enrichment/sending/social/Reddit/ad writes/scheduler activation remain off. Named contacts, tasks, Ashley, Gmail, gameplay/server/host unchanged. This local candidate does not change Git main or the deployed Website. Source and evidence remain local pending review.

Reproduce using the existing owned QA utility container: node devtools/stop-before-send/verify.mjs --baseline NEW_OUTPUT.json, or --candidate NEW_OUTPUT.json. Existing evidence paths are refused. The helper verifies its Docker endpoint, owner token, private database and cleanup. PostgreSQL lock behavior reference: https://www.postgresql.org/docs/17/explicit-locking.html .
