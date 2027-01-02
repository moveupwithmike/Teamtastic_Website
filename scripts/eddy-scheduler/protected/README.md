# Protected scheduler report · offline review

`reporting.sql.in` is an uninstalled, standalone design against website commit `a67d235`. It contains no schedule or migration. Keep it out of migration, deployment and seed paths. It changes no existing grant, guard, collector, job, pilot, outreach setting or business record. The only objects it creates are the reporting schema and its contents plus one new public RPC. Review DDL transactionally in a disposable, synthetic database only.

The Office launch page makes a single GET through its authenticated server client. Missing or expired evidence shows as a launch blocker. Shipping this reader ahead of the database work would leave the scheduler report unavailable. The two sales pilots, outbound controls and activation code are independent of this change.

## Access and freshness

- A single private row starts empty with no approval. RLS is enabled with no application policies. Explicit ACL denial on the table is essential because service roles may bypass RLS. Keep `eddy_reporting` out of exposed schemas.
- Only a session logged in and running as `postgres` may publish. The invoker function `eddy_reporting.refresh()` takes no input, locks the row, consults the existing guard and checks application privileges before using the existing v1 monitor as the owner. It never runs a monitored job. No code here supplies approvals or schedules refreshes.
- The owner-rights security-barrier view intentionally projects only the fresh summary. The service role can select that view and execute `public.get_eddy_protected_scheduler_monitor()`. Both use the same time filter. No function uses elevated execution privileges. Direct service-role access to the underlying table, approval fields and publication function has no grant.
- The RPC takes zero arguments. SQL NULL means unavailable. The consumer must also fail closed on RPC errors, malformed data or clock drift. Never substitute an old result, call the prior RPC as fallback, or infer permission to act from a healthy report.
- Publication requires at least 24 hours plus the maximum ten-minute slot grace interval of observations, at most 60 seconds apart. An invalid report or failed prerequisite clears the observation window on a successful transaction. A gap starts a new window. Aborted transactions cannot clear earlier data, so the view independently expires it after 60 seconds or at approval expiry, whichever comes first. A future heartbeat would need a reviewed cadence comfortably below 60 seconds and a fresh transaction for every sample. Samples cannot detect changes between observations.
- Each published snapshot is rebuilt from the 16 approved job names, v1 states, counts and UTC timestamps. The complete reconstructed value must match the source exactly. Health failures remain visible as blocked reports. Extra fields, incomplete history and malformed evidence yield no report. No transport data, commands, exception text, recipients or job IDs enter the snapshot.

## Blockers before any rollout

The current trust guard in `20270101201000_eddy_async_completion.sql` requires service-role cron schema usage and reads. This design prohibits that schema access. The earlier `20270101193500_eddy_verified_scheduler_receipts.sql` also grants service-role receipt reads and execution of the receipt helper. The original monitor is also executable by the service role. The owner publisher requires all three legacy access paths to be closed. **The current combination must stay blocked.** Denying schema access alone does not resolve underlying write privileges such as inherited DELETE. Do not bypass, weaken or replace the guard to force green results.

Before even proposing activation, obtain Supabase's supported permission resolution. Independently review effective grants, inherited and indirect access, cached sessions, ownership, default privileges, collector integrity, all affected jobs and invoker dependencies. Require owner-only access to raw evidence and receipt readers, a separately reviewed compatible guard, and regression tests against the real reviewed definitions. Rehearse role denials and time boundaries with fictional data. Reassess the 60-second freshness budget under load.

A future approval process must record independent evidence and a bounded review period, start the window at actual approval and atomically clear the previous heartbeat and report on every change. There is no implicit approval or switch in this template. On a trust change, stop any future publisher, invalidate approval and clear both timestamps and the report together. Verify the RPC returns no result, check application caches, and keep dependent certification unavailable. Never replay jobs during rollback.

## Local verification

From the website root with the same isolated `@electric-sql/pglite` 0.3.14 used for the scheduler rehearsal, run

```sh
node --test scripts/eddy-scheduler/guard.test.mjs scripts/eddy-scheduler/isolation/isolation.test.mjs scripts/eddy-scheduler/protected/*.test.mjs
npm test -- 'office/(private)/launch'
```

The SQL test runs in memory with fictional roles, schedules and receipts. Each transaction rolls back and checks that the private table is absent. No migration file executes. The recovery test extracts only the pause and rollback body for temporary fictional tables. One scenario uses the existing permission query unchanged. The success scenarios model a different future permission check **only in the test**. They replace the requirement for direct service-role reads with denials for all three application roles while preserving the existing checks on evidence writes, raw transport, owner capabilities and timezone.

The time window in the database scenarios is simulated. A separate model advances observation by observation. These exercises do not establish real elapsed coverage, hosted role isolation, pooled session behavior or worker delivery. The Office reader checks freshness when loading the page. An already open page is a timestamped snapshot and must be refreshed to check again.

## Candidate for certification and activation

`release-guard.sql.in` is a local alternative definition for the read function in `20270101171100_eddy_certification_safeguards.sql`. The existing migration remains untouched. Do not concatenate, apply or schedule these templates. The original proposal still refers to the unprotected scheduler function. Replacing only the dashboard reader leaves that dependency unresolved.

The candidate requires the same service-role reader for Office, sign-off and activation. A legacy policy file declares owner execution for sign-off. Rehearse the actual invoker configuration and verify the effective caller before release. With any other role, including the database owner, the public summary is unavailable and the candidate refuses to certify. It adds no privileged fallback.

Both decisions require the exact publication timestamp, 16 unique expected jobs with current successes, zero failures and all existing independent launch checks. The candidate rejects contradictory core checks and missing observation counters. All 12 distinct B2B checks must pass with no external messages. A stored seven-check success cannot substitute for the complete test. The normal named sign-off procedure and independent emergency pause remain necessary.

### Verification and rollback before any future activation

1. Verify the actual function owners and effective roles for Office, sign-off, activation and resume in an independently authorized hosted rehearsal. Verify all trigger bindings and compare the full reviewed definitions. Under an unexpected owner, stop and review. Never widen the reader grants as a shortcut.
2. Exercise the full calling chain, permission drift, missing and stale evidence, loss of a receipt, rollback and a stopped publisher. Require positive transitions to fail closed. Emergency pause and safe rollback must remain available even if every read fails.
3. On regression, keep activation and outreach off. Stop any publisher, quarantine the protected row and verify both decision paths block. Preserve signed history. Do not restore legacy reader access or replay business work. Rehearse restoration of the last safe reporting configuration separately before restarting observation.

The tests exercise the actual candidate read function and filtered summary with synthetic tables under both database roles. They check trigger and recovery wiring in source only. The recovery fixture exercises pause and rollback only. These tests do not run real sign-off or activation, or prove provider behavior, hosted permissions or a real 24-hour observation.
