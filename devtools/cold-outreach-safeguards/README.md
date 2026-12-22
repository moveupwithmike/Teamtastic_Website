# Local cold-outreach safeguards

Review-only SQL and fictional tests. No deployed worker imports this package and no migration runner installs it.

`review.sql` adds a business-calendar calculator and a recipient-wide additional hold check to the accepted handoff preparation/final-authorization checks. The accepted sender, exact approval/identity checks, stop checks and connection-bound recipient lock remain necessary. A null additional hold reason is not approval, scheduling or sending authority.

No calendar or history-completeness review is installed by default. Fixture-only 3/4-business-day gaps and all-day windows are test parameters, not approved live configuration. Configure a reviewed IANA timezone, allowed hours, explicit holiday dates and coverage before any separately approved use. Missing/expired calendar/history evidence holds. Provider acceptance counts toward the three-cold-email ceiling but cannot establish the delivery anchor for a follow-up. The calendar uses signed-webhook delivery evidence's conservative server observation time.

The limit counts saved prospect identity and normalized mailbox across campaigns. Attempts/messages/sent drafts sharing a provider receipt count once. Uncertain attempts, missing lineage and conflicting/legacy evidence hold rather than creating a fresh allowance. It does not resolve arbitrary real-world identity changes or prove absence of external correspondence. Concurrent pending attempts may both hold; there is no automatic winner or retry.

## Verified local scope

- `verify.mjs NEW_RESULT.json`: 38 focused groups, owned isolated PostgreSQL, fictional records, fake sender only.
- `../handoff-adapter-prototype/verify.mjs NEW_RESULT.json --cadence`: 32 accepted full-schema coordinator groups with the additional gate and explicit fictional calendar/history fixtures.
- Same owned helper, driver, timeouts and original regression assertions. The opt-in mode leaves the default regression mode unchanged.

Use the resource-recording stage runner for one heavy stage at a time. Never reuse an evidence output filename. Existing recovery/failure evidence must remain intact. A failed infrastructure stage stops verification; do not weaken assertions or enlarge deadlines to get a pass.

## Saved-date integration — local only

`saved-schedule-package.mjs` renders an atomic review package from `saved-schedule.sql` and a SHA-pinned accepted finalizer. It preserves the finalizer identity/grants and original history handling, removes the acceptance-plus-minute date, and refreshes after confirmed history recording. Delivery insert hooks cover before/after-finalization ordering. The backend diagnostic ledger explains schedule/hold decisions without authorizing dispatch.

`verify-saved-schedule.mjs NEW_RESULT.json` exercises 36 groups with controls off, no sender, and isolated fictional receipts. The full-schema verifier supports `--cadence --saved-schedule`; the opt-in leaves default regression behavior unchanged. Current evidence: [saved-date review](../../docs/tracking/evidence/cold-outreach-safeguards/SAVED-SCHEDULE-REPORT.md).

Regular derived scheduler faults hold the date and preserve original history/delivery evidence under tested backend permissions. Transaction cancellation/deadlock failures propagate through the existing failure/retry path. Stopped states never resume, and three total cold messages end the sequence even if a fourth template exists.

No live default policy, hosted body/permission compatibility, source-history certification, bulk reconciliation or deployment is provided by this local PASS. Policy/history corrections require explicit per-enrollment refresh; no historical backfill or automatic campaign re-entry is installed. All production findings and Phase 2 deferrals remain open until separately accepted/applied.
