# Scheduling and three-email limit — publication review

**Ready for review of an inactive source-only PR. NO-GO for hosted SQL application or activation at this checkpoint.** Nothing has been committed, pushed, merged, deployed or applied by this review.

## What the fix does

- Plans follow-ups from confirmed provider delivery, using a reviewed business calendar rather than elapsed minutes after API acceptance.
- Saves/refreshes the next date whether delivery arrives before or after history finalization.
- Counts no more than three cold emails for the saved prospect/normalized mailbox across campaigns. Duplicate receipts do not create extra allowance; unresolved attempts hold.
- Keeps replies, opt-outs, bounces, bookings and paused/stopped states from resuming a sequence. Three emails complete the sequence even if a fourth template exists.
- Preserves original history, exact approvals and the existing final sender checks. A saved date or diagnostic result never grants sending permission.

## Two separate scopes

| Scope | What would change | Recommendation |
|---|---|---|
| Inactive Git publication | Six local package files, one opt-in devtools verifier change, two status files, curated evidence and this review. Exact paths/hashes are in `MANIFEST.json`. No runtime/worker, migration-runner, dependency, workflow, guard or cron changes. | Ready for owner review; publication is not authorized yet. |
| Future hosted installation | Three protected tables, calendar/count/gate functions, the preserved base stop-check alias/new wrapper, saved-date refresh functions, two delivery-evidence triggers and the finalizer replacement. | Not approved or currently proven compatible. Fresh baseline/role/dependency review and separate application/test-data approval required. |

Source publication alone would not install these database objects, deploy a worker or activate nurturing. There is no worker to deploy in this proposed source release. The SQL remains outside automatic migration paths.

## Exact source and database artifacts

| Artifact | Purpose |
|---|---|
| `devtools/cold-outreach-safeguards/review.sql` | New `cold_outreach_policy`, `cold_outreach_history_reviews`, calendar calculator, shared cold-touch counter and additional gate; renames the existing stop check to `marketing_handoff_stop_reason_before_cadence` and wraps it. Requires the separately reviewed handoff primitives already to exist. |
| `devtools/cold-outreach-safeguards/saved-schedule.sql` | New RLS-protected `cold_outreach_schedule_state`; invoker-only refresh/try-refresh; `cold_schedule_delivery_lock` and `cold_schedule_delivery_refresh` triggers on `email_delivery_evidence`. |
| `saved-schedule-package.mjs` / `SAVED-SCHEDULE-CANDIDATE.sql` | Renderer / exact tested finalizer package. Changes only recipient-lock ordering, removal of premature minute-based dates, and refresh after recorded history. Repository finalizer SHA is pinned; `CREATE OR REPLACE` preserves its identity/grants in the local test. |
| `verify.mjs`, `verify-saved-schedule.mjs`, existing devtools verifier | Fictional tests and opt-in `--cadence --saved-schedule`; no application wiring. |
| Canonical status/evidence | Distinguishes local PASS from unchanged live behavior and retains failed-run evidence. |

The rendered saved-date SQL SHA-256 remains `e5c144324cf3c41b639ccc43d02f0160c268dc8aca36e0da29a03e5b35b19088`. Its required gate/prerequisite artifacts are separate; **the rendered file is not a standalone production installer**.

All new functions use invoker permissions; new table/function rights are restricted to the tested backend role with guest/authenticated denials. This does **not** prove the proposed restricted-login executor has the new dependencies. No service-role inheritance, BYPASSRLS or networking grant is proposed as a shortcut.

## Evidence verified for this review

Current tested source hashes match the prior integrity receipt:

- 36 saved-date integration groups PASS.
- 38 calendar/cross-campaign limit groups PASS.
- 33 full-schema/coordinator/security groups PASS.
- Lint, Node syntax, frozen/no-remote Deno dependency check and independent exact-root cleanup PASS.

These are local fictional/owned-database results. No heavy test was repeated merely for this documentation review. Any subsequent source/package/baseline change invalidates the affected evidence until retested. These three devtools harnesses are not automatically run by the present GitHub workflow; their Mac-owned utility-container setup must not be mistaken for portable Ubuntu CI coverage.

## Git and deployment boundary

Fresh read-only remote main is `d90482fe09fb2faf8d91ac8bf43882948ca6542b`, matching local main. The existing QA branch base `b69815e807fc0394279627e003ecf5b945c80fd0` is an ancestor of main, with an identical committed tree. No reconciliation/merge was performed. Reuse the existing branch for any subsequently approved source publication; no new branch is needed for this plan.

Classic main protection requires `check`, `database-regression` and `edge-functions-typecheck`. The owner approval boundary still applies even though GitHub requires zero formal approving reviews. Existing CI includes unchanged isolated game-RPC fixture tests; publishing would trigger those baseline checks, but would not modify or run the live game/server/host dashboard. They are not new gameplay acceptance evidence. Do not edit/skip required checks to get a merge. If Actions cannot run, stop rather than bypassing protection.

The current workflows contain verification/artifact-upload jobs, not deployment/application steps. The unchanged `vercel.json` guard is `git.deploymentEnabled=false`; cron definitions are byte-identical. Before and after any approved push/merge, inspect actual Vercel deployment metadata to prove no deployment started. This review did not inspect hosted Vercel settings and does not substitute a local guard for that future observation.

## Hosted blockers that source publication does not resolve

1. Confirm the handoff claim table, stop-check/prepare/lock functions and supported stop-writer coordination exist in the intended hosted system. Their presence cannot be inferred from a local fixture.
2. Compare current hosted function bodies/ACLs/schema against the exact tested baseline. The renderer only pins the repository migration; do not overwrite a newer hosted fix.
3. Reproduce the actual restricted-login/executor permissions against the new policy/history/ledger tables and helper calls. The 33-group service-role test does not certify that different role. Resolve supported no-extra-networking setup separately.
4. Account for background history recovery and delivery callbacks. The current worker performs `recoverMarketingHistory` before checking `prospecting_enabled`. **Sending off does not prevent history repair or delivery-triggered date writes.** A future installation must have an approved record-impact/maintenance scope; otherwise stop. Do not disable authoritative receipt capture casually to avoid those writes.
5. Review the real calendar/cadence and authoritative fresh history source. Fictional 3/4-day values, holidays and review rows are not live defaults. No automatic backfill, rescheduling list or policy rows are included.

All five production findings/seven deferrals remain OPEN. No live-provider result, rollout or 50-prospect activation is certified here.

## Evidence publication and local retention

The manifest proposes publishing reproducible source, successful **and failed** test receipts, resource stages, cleanup/integrity records and review summaries. Full machine-process and raw VM/backend-log captures stay local unchanged; `LOCAL_DIAGNOSTIC_SUMMARY.json` preserves their hashes and relevant failure facts. No evidence is deleted. This avoids adding unrelated personal app inventories/internal feature logs to Git. A bounded credential-pattern scan of included files is recorded as a limited check, not a comprehensive security certification.

## Decision requested later

An eventual approval should name **source-only publication through a draft PR**, required checks and no-deployment verification. It must not be interpreted as SQL application, hosted fixture writes, worker deployment, enrichment or sending approval. See `VERIFICATION_AND_ROLLBACK.md` and the exact proposed PR text.
