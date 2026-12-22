# Saved follow-up dates — local integration review

**Recommendation: PASS for the approved local scope. Not applied live; not activation approval.**

## What changed

The local review package now connects persisted `sequence_enrollments.next_action_at` to the tested business-calendar calculator:

1. Finalizing an API-accepted cold email records the original history but clears the premature minute-based next date.
2. A future date is saved only after the exact recorded parent, original approval/snapshot, history review, approved next template and signed provider delivery evidence are available.
3. The saved date uses the configured business-day gap from the conservative delivery-observation timestamp, with timezone, allowed hours and supplied holidays. Late processing moves forward to an allowed window.
4. Delivery evidence before finalization is picked up by finalization; evidence after finalization refreshes the relevant enrollment. Both paths lock the recipient before the enrollment row.
5. Stopped/paused/completed enrollments stay stopped. Replies, suppression, booking and bounce/complaint evidence clear future dates. The third cold email completes the sequence even if a fourth template exists.

The shared recipient-wide touch counter is reused by the final gate and schedule refresher, avoiding separate interpretations of the three-email limit. No new approval, sending, scheduling activation, campaign re-entry or recovery permission is derived from a calculated date. The existing final sender gate still revalidates controls, exact approval, stops, identity, history, calendar and the limit.

`cold_outreach_schedule_state` is a backend-only diagnostic ledger. It records a schedule/hold reason and source receipt/calendar reference; it is not authoritative email history or dispatch permission. No Office UI, owner tasks or composer integration was added.

## Package and source boundaries

- `saved-schedule.sql`: invoker-only refresh, conservative error hold, delivery-trigger hooks and protected diagnostic table.
- `saved-schedule-package.mjs`: verifies the accepted legacy migration SHA-256 and changes exactly three finalizer sites: recipient lock ordering, removing acceptance-plus-minutes, and calling refresh after history is recorded. `CREATE OR REPLACE` preserves the existing function identity and grants.
- `review.sql`: shared read-only cold-touch count; existing additional gate retained.
- `SAVED-SCHEDULE-CANDIDATE.sql`: the exact rendered local package, matching both saved-date and full-schema test receipts.

Canonical runtime/migrations are unchanged. These are review artifacts outside automatic deployment/migration paths. The source pin verifies the repository copy, **not the current hosted function body**. Fresh hosted compatibility/body/permission review remains required before any separately approved application.

## Verification

| Stage | Result | Evidence |
|---|---|---|
| Saved-date integration, holds, permissions, rollback and concurrent ordering | **36/36 PASS** | `saved-schedule-focused-3.json` |
| Calendar/cross-campaign limit/fake-transport regression after shared counter extraction | **38/38 PASS** | `saved-schedule-gate-regression.json` |
| Captured full-schema coordinator regression plus new invoker/RLS privilege checks | **33/33 PASS** | `saved-schedule-full-schema.json` |
| Scoped ESLint | PASS | `../handoff-coordination/saved-schedule-lint.stage.json` |
| Deno entrypoint/dependency check with frozen lock and remote imports denied | PASS | `../handoff-coordination/saved-schedule-deno-check.stage.json` |
| Node syntax | PASS | Changed/new verifier and package entrypoints checked |
| Independent exact-root cleanup | PASS | `saved-schedule-cleanup.json` |
| Protected runtime, dependency, helper/driver and guard integrity | PASS | `SAVED-SCHEDULE-INTEGRITY.json` |

**107 passing groups in the final three database stages**, not 107 separate modules. Resource-intensive stages ran sequentially with resource receipts. The final saved-date stage took 169.204 seconds, gate regression 21.895 seconds and full-schema replay 65.764 seconds; no deadline or assertion was increased. Normal/strict whole-Website checks and a Webpack build were not rerun because runtime/Next code and dependencies did not change.

Additional proof includes:

- A one-minute legacy step delay cannot create an early date: the saved value follows the explicit 3/4-business-day fictional policy.
- Delivery-before/finalization and finalization-before/delivery transactions both show real recipient lock waits and no lost scheduling wakeup.
- Reply/opt-out transactions committed first prevent finalization from restoring a date.
- Transaction rollback restores both the previous date and diagnostic row.
- Duplicate finalization/duplicate source event does not change the date or original history.
- Injecting an ordinary scheduler failure retains the signed delivery receipt and original history, clears the date under the tested backend permissions, and records a SQLSTATE hold. Deadlocks/timeouts retain the established transaction failure/retry behavior; they are not swallowed to manufacture a pass.
- Original drafts, approvals, attempt snapshots, messages, tasks and controls are unchanged by delivery-driven schedule calculation in the tested source-integrity case.
- Anonymous/authenticated roles cannot read/write the schedule ledger, execute refresh/try-refresh or use the counter. New functions remain invoker-only and the ledger has RLS.

## Preserved failure and cleanup

`saved-schedule-focused-1.json` records 27 passing groups and the fault-injection fixture's SQLSTATE 42P13: its temporary replacement omitted the existing parameter names. The fixture was corrected to preserve parameter names/defaults; no application protection was changed. `saved-schedule-focused-2.json` then passed all initial 31 groups. The final 36-group run adds rollback and four real concurrency scenarios.

Every run's owned cluster was removed. A separate Docker exec verified all five exact roots from this task absent, including the failed fixture run. QA and game services were passively observed running with available health checks healthy. No game execution, restart, unrelated container action or shared QA database reset occurred in this task.

## Remaining boundaries and next step

The local saved-date gap is resolved in the tested scope. Production is unchanged and remains unverified for this package. The next step is publication/application review of the inactive source and exact SQL, with fresh hosted body/schema/role checks and a rollback plan; no publishing/application is authorized here.

The intended operational calendar, timezone, holiday coverage, cadence and authoritative fresh history-review source still require their own reviewed configuration. Fixture values are not live defaults. The tests use America/New_York and explicitly supplied fictional holidays; they do not certify every jurisdiction/calendar or timezone database version.

Policy/history corrections use an explicit **single-enrollment** refresh. There is no bulk historical backfill or automatic campaign restart. Existing live enrollment dates were not changed; any future reconciliation needs a separately scoped record list and approval. Hosted restricted-login/dependency guidance and the other production safeguards remain separate blockers. All five production findings and seven Phase 2 deferrals stay OPEN pending their own acceptance/application.

Sending/enrichment, social publishing, Reddit and ad writes remain off; Stripe simulated; deployment guard/crons unchanged. No provider calls, hosted changes, named-record/task/Gmail changes, push, merge, deployment or activation. Work remains uncommitted on the existing QA branch; main is untouched.
