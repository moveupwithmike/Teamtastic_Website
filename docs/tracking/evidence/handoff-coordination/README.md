# Coordinated handoff — local PASS, production NO-GO

User authorized continuing the remaining handoff race locally, fixing/testing it, updating status and reporting before publishing. Previous local candidate f6bae64 recorded a reply committed after final authorization still reaching fake transport. Its evidence remains unchanged; exact prior source is archived with hashes under v1-reference.

## Outcome

All 34 final isolated checks pass, all 369 Edge regressions pass and scoped lint passes. Three stop types (recorded reply, opt-out, hard bounce) committed in the old gap now cause zero fake-provider calls. Tests observe real PostgreSQL waits, not a sleep or queued mock: if the stop owns the lock first, the sender waits for commit and denies transport; if handoff already owns the lock, the stop cannot commit before provider invocation. The latter waiting transaction is explicitly NOT reported as committed, and no recall is promised. BOUNDARY.md specifies the exact scope.

## What changed

Three existing Edge files (email helper, marketing delivery helper, approved-outreach handler), one new coordinator module, two test files, a local atomic SQL review package and owned QA adapters. Preparation issues a durable one-use token; the actual call needs the same verified database backend/transaction to hold the recipient lock across HTTP invocation and bounded receipt-body reading. BEFORE triggers on inbound-message and suppression writes use that lock. Lost/malformed/duplicate outcomes hold and do not resend. A planned session close cannot destroy an unread response body; bodies over 64KiB hold safely. Without a configured coordinator factory, the worker fails visibly before claiming drafts; direct uncoordinated prospecting fails closed.

Only an owned local persistent psql adapter is provided. It verifies identity and the actual recipient lock/claim, uses separate service connections for concurrency, monitors its connection and aborts on observed loss. It accepts no hosted URL or credentials. No production adapter, live server configuration, migration application or activation was performed. The atomic SQL remains outside auto-discovered migrations: one backend-only RLS table, four invoker functions and two triggers. No composer or autonomous dispatcher was introduced.

## Verification and preserved failures

Final coordinated-final stage: 34 checks, 50.558 seconds, peak child RSS about 87MB; all owned clients/private PostgreSQL resources removed, final fictional controls OFF. The prior successful 34-case run is also retained. Tests include the nine earlier approval/identity/control changes, competing workers, lost/duplicate token outcomes, both orderings for all three stops, real backend termination before/during transport, and browser permission denial metadata. Full Edge tests use the frozen lock and cached dependencies with NO runtime network permission. External fetch is forbidden in the SQL verifier; transport is an in-memory fake. Fixture production-classification/enabled fields exist only to exercise the positive branch in this independent private DB. Real controls and contacts are never accessed.

The first run was interrupted for slow repeated client startup. A cleanup client timed out; a fresh read confirmed the owned server stopped, then its OWNER token was revalidated and directory removal verified. Recovery/timeout receipts are retained; no shared Docker restart. Persistent-client framing initially left unterminated mutation SQL buffered; framing was corrected and tested. An expected SQL rejection then closed a reused psql connection, causing the next barrier not to become ready; SQLSTATE-aware error reporting now preserves service connections while returning the error. Schema/lease sessions still stop on SQL errors. A real session-ready barrier and fail-fast premature completion check replaced the premature timing assumption. Original failed/interrupted records remain; none is relabelled PASS. All owned leftovers from interrupted runs were independently cleaned and documented.

## Production boundary

Local success closes the tested committed-recipient-stop window only. Hosted dedicated/sticky connection adapter, shared-schema trigger/RLS/role compatibility, global/manual cancellation paths, operational capacity/timeouts and separately approved publication/installation remain outstanding. Inbound nurture and transactional cancellation are not newly certified. Five original production findings and seven Phase2 deferrals stay OPEN; this is not approval for the 50-prospect sending beta.

No push, merge, PR, deployment, live provider access, real record/task changes or operating-control changes. Guard/crons byte-identical; enrichment/sending/social/Reddit/ad writes and scheduler activation OFF, Stripe simulated; named records, Ashley, Gmail, gameplay/server/host untouched.

Run node devtools/stop-before-send/verify-coordination.mjs --candidate NEW_OUTPUT.json with the existing owned QA utility available. Existing evidence paths are refused. The V1 candidate runner is explicitly historical; its baseline mode remains available. No broad Website build was rerun for Edge-only changes; Deno type checking and full Edge regressions cover the changed consumers.
