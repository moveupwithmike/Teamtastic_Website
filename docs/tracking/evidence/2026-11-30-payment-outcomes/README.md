Current publication and installed sandbox-only design are recorded in [payment release evidence](../2026-11-30-payment-release/verification.json). The shared-function candidate below was not installed; its original production functions remain unchanged.

# Website sandbox payment outcomes — November 30, 2026

These are isolated Website tests against Teamtastic sandbox `acct_1S4uf6PQW4n92gLu`. They do not certify production payments or game delivery. The Website changes and guarded two-function migration are unpublished. The installed payment definitions and operating-control hash are unchanged (`database-proof.json`).

- `final-provider-checks.json`: actual Website status responses, paid retry/session count, provider-signed replay CLI result and rejection-only bad signatures/mode.
- `signed-deliveries.json`: raw-signature-preserving local forwarding of actual Stripe events, including duplicate delivery with one receipt. The local filter forwarded only run metadata/allowlisted request IDs. No hosted webhook endpoint was created.
- `provider-progress.json`: actual delayed bank success/failure and pending/failed refund outcomes. These are not invented event fixtures.
- `database-proof.json`: four sandbox-only receipts, two matched Website refunds totalling $200, zero commercial ledger/conversion/booking; six notices suppressed with zero attempts. Exact payment function hashes prove the candidate was not installed.
- `db-baseline.*`, `db-rehearsal.*`, `rollback-rehearsal.*`: eleven assertions against old functions, candidate functions and exact rollback respectively. All work is transactionally rolled back. `sql-rollback.sql` preserves the reviewed prior definitions. Migration source guards refuse a changed baseline.
- `provider-cleanup.json`: fake indefinitely-processing bank payment canceled; unpaid replacement Checkout expired; non-default sandbox method configuration deactivated. Default configuration unchanged. Local test services were stopped.
- Screenshots: browser paid, partial-refund and bank-verification return pages. Full-refund/expired states passed through the actual API. The final browser reload timed out; no additional browser result is claimed.

The default sandbox method configuration had bank payments unavailable. A separate non-default sandbox configuration enabled only these local bank tests and is now inactive. Nothing was enabled on the default or live account. The Website's optional configuration variable is unset in production.

Remaining: publication/review of the Website changes and two-function candidate, deployed sandbox verification and the full failed-bank Website browser cycle. Failure is currently covered by actual provider failure plus automated webhook/rollback database checks. Production payments, gameplay, game server and Host dashboard were left unchanged; sending, publishing, Reddit and ad writes stayed Off.

Database disposal completed after explicit owner approval: exact-ID cleanup removed 3 QA leads, 3 prospects, 4 payment requests, 4 receipts, 2 refund records, 5 tasks and 6 suppressed notices. Independent readback confirmed zero scoped rows, including score history. Full operating-control hash and both production payment-function fingerprints are unchanged. Immutable audit and Stripe sandbox history remain. See `approved-qa-cleanup-verification.json`, executed `approved-qa-cleanup.sql` and independent `approved-cleanup-verification.sql`. The earlier proposed SQL is retained as historical review evidence.

Validation: full production webpack build passed (including new status API/return page). The original check passed 954 tests. After four proposal regressions were added, the repeat passed 957/958; one unrelated reporting test hit its 5s limit during concurrent build, and its unchanged 31-test file passed separately at the default timeout. Lint/normal and strict types pass; fresh audit reports zero vulnerabilities. No timeout threshold or unrelated implementation changed. 148 browser assets contain none of the configured server credentials.
