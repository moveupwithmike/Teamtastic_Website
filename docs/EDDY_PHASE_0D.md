# Eddy Phase 0D · Review and recovery

This package is for local review. It does not authorize a production change, a send, a scheduler change or a record correction. The website and game app share these database objects. Coordinate a single migration owner before any release. The website contains the candidate here. Never apply another copy through the game repository.

## 1. Rebooking stays in review

The completion trigger records a review candidate only for a newly completed event with a production client, a matching primary prospect and administrator, one already-won deal and a verified positive live payment. An event alone cannot change a sale. Unpaid, manually paid without matching gateway evidence, ambiguous, archived, test, cancelled, refunded, no-show and unverified cases require separate human review. There is no historical backfill. A late payment or a missing link corrected after completion does not automatically add a review.

The cooldown is 2,160 hours from recorded completion. The existing processor flags at most 100 reviews per run, defaults to 25 and skips locked rows. Pending rows without a new evidence revision stay out. Read only `automation.eddy_rebooking_review_queue` as the owner. The ready timestamp alone is insufficient. The view checks the current identity, payment, suppression, unsubscribe, open deals, later events, bookings and active enrollments again. The processor's result now counts newly flagged reviews. No status is promoted to enrolled.

There is no sending or approval action in this release. Even a configured sequence cannot create a deal, draft, message, task or enrollment through this code. Future outreach requires a separately reviewed implementation with explicit authorization bound to the recipient and evidence, revocation handling and another eligibility check at delivery. Leave the seven Previous Inquiries, 387 prospects hosted for other providers and manual game follow-ups separate.

## 2. Permissions and deployment history

Run `supabase/review/eddy-phase-0d-preflight.sql` from an owner session inside a read-only transaction with errors set to stop, before and after any separately approved release. The file checks the 74 public and 15 automation server procedures, the additional Planner gate, 15 invoker views, private evidence permissions, portal safeguards, rebooking function ownership, API role boundaries and disabled outreach switches. Stop on any exception. The inventory checks names, overload counts and effective privileges. Compare the actual production signatures and policy definitions to the approved baseline separately. A policy count cannot prove equivalent behavior.

The restricted-login experiment remains parked. Run the existing metadata-only `devtools/hosted-restricted-login-review/public-network-guard.sql` separately if reconsidering that project. Its refusal under inherited PUBLIC network authority is expected. Do not provision handoff roles, change shared network permissions or inspect queue data as part of Phase 0D.

| Version | Scope | Treatment |
| --- | --- | --- |
| 20261217230344 | ROI normalization | Same statement body as the prior website filename 20261217224340. Check each environment for either alias. |
| 20261230205638 | Private Keyword Planner pause | Preserve the pause independently of reporting and weekly draft approval. |
| 20261231015057 | Historical contacts and incident separation | Earlier definition of the task queue. Subsequent migrations replace it. |
| 20261231140349 | Review-only rebooking | Sole new candidate. Requires shared event trigger and processor, reporting views and reviewed owner/grants. |

The first three versions correspond to the previously reviewed hosted ledger. Never replay them against that ledger. Compare versions and statements before any future action. If an environment differs, stop for reconciliation. Avoid blanket pushes, history edits and full migration replay. The website alone lacks the original shared schema.

## 3. Release and recovery checklist

1. Save private snapshots of deployment references, shared migration entries, function definitions and configuration, grants, owners, trigger state, cron command and execution role, flags and row revisions. Verify a recovery point exists. No application deployment is required for this SQL change.
2. Verify the real schema and role behavior in staging, including anonymous, customer, unrelated customer, expired session, inactive user, staff, service and scheduled owner. Check an actual game completion, latency and retry behavior. Confirm service access to every invoker dependency. Run preflight and compare the live trigger and processor source with the reviewed versions. The migration refuses a changed baseline.
3. Only after approval, apply the sole new candidate as one transaction. Validate the existing schedule and grants. Compare counts with a fresh baseline, including 25 open tasks and 80 cancelled at last review, seven previous inquiries and 387 warm prospects. Verify no historical rows were changed. Watch a full scheduled cycle. Check for zero new rebooking deals, messages, enrollments or outreach drafts. Keep routine reporting and independent transactional booking mail unchanged.
4. Before commit, roll back the transaction on any discrepancy. After commit, use a narrow correction. If a safety hold is approved, start a fresh transaction and load `supabase/review/eddy-phase-0d-hold.sql`. Call `select pg_temp.hold_eddy_rebooking()` only after checking the release fingerprint. It replaces just the trigger and processor bodies with inert implementations, preserving the event write, scheduler, grants, rows and journal. Verify that a processor invocation returns zero, that the trigger returns the event and that access remains restricted. Commit only after verification. A hold leaves prior review evidence visible. Suspend use of the queue during recovery. Restore reviewed function definitions via a new corrective migration after validation. Never reinstall the unsafe historical functions from the test fixtures.
5. If an independent application rollback is required, identify the verified prior deployment and compare unrelated changes before switching traffic. Application rollback cannot undo SQL. Never restore the 80 cancelled tasks as part of this recovery.

### Optional corrections require separate approval

The two February 2027 test entries are excluded from review automatically by their missing revision. The migration leaves both pending and preserves the February 27 cancellation. Status cleanup is optional and separate.

* Preview privately in UTC. The SELECT defining `eddy_exclusion_preview` in `supabase/review/eddy-phase-0d-exclusions.sql` can run alone as a read-only query. The helper file itself creates a protected journal and temporary routines. Do not include it in a migration.
* If authorized, use a serializable transaction with errors set to stop. Load the helpers and review `select jsonb_agg(to_jsonb(v) order by v.id) from pg_temp.eddy_exclusion_preview v` privately. Roll back this preview transaction. Require exactly the reviewed fixture and rehearsal, one per timestamp. Any missing marker, new association or changed classification requires renewed review.
* Only after explicit approval, reload in a fresh serializable transaction and pass the **saved** two-row manifest to `pg_temp.exclude_eddy_rehearsals(jsonb)`. Never substitute a freshly generated manifest. Verify exactly two skipped rows, unchanged cancellation and correct journal. Save the returned batch UUID privately. Commit only after comparison.
* To undo an approved batch, use a new serializable transaction, reload the file and call `pg_temp.undo_eddy_exclusions(uuid)` with the batch UUID. Verify exactly two restored pending rows and retained audit entries. The helper rejects stale rows or changed source evidence. Roll back on any mismatch. Restoration records a new modification time.

## Local verification

Use `bash scripts/test-eddy-phase-0d.sh` and `bash scripts/test-roi-tracking-pages.sh` with the cached PostgreSQL 17 Alpine image. Both create isolated containers with networking disabled. The Phase 0D tests exercise actual migrations, a captured legacy trigger baseline, synthetic portal sessions, and inert substitutes for absent legacy grants. They test the preflight itself, not current hosted access. The ROI test captures the fixture's original function before verifying manual and transactional recovery.

Also run website tests and coverage, lint, both TypeScript checks, dependency audit, Edge Function checks and tests, production build and the isolated game RPC test described in CI. No fixtures belong in a shared database.
