# G1 local privilege fix — PASS for isolated scope only

The owner authorized revoking only authenticated TRUNCATE on public.leads in a fictional database. This report does not authorize or claim a production fix. Production G1 remains OPEN; hosted I3 integration remains NO-GO.

## What changed

The sole candidate privilege action is:

```sql
REVOKE TRUNCATE ON TABLE public.leads FROM authenticated;
```

The guarded candidate is in `devtools/g1-leads-truncate/revoke-fixture-truncate.sql`, outside production migrations. It refuses a database without the owned private-cluster name, disposable database name and exact fixture marker. It checks baseline permissions and aborts atomically if an alternate permission path remains. It never revokes other grants or changes policies, roles, controls or application records.

The representative PG17 fixture has ten labelled fictional leads, restrictive staff-only RLS and synthetic actor roles. It is not a clone or certification of hosted policy semantics. Source-backed Website capture/Office checks use mocked dependencies, not real contacts, notifications or providers.

## Requirements and evidence

| Planned check | Result | Fresh evidence |
| --- | --- | --- |
| G1-T1 baseline | PASS | Ten fictional leads; authenticated effective TRUNCATE true, anon false; ordinary nonstaff actor sees zero rows. |
| G1-T2 demonstrate original risk | PASS | In a rolled-back fictional transaction, a nonsuperuser authenticated role sees zero rows under RLS but truncates the table. Read-only is off. Original rows are restored by rollback. |
| G1-T3 exact permission delta | PASS | Direct ACL and effective 24-cell role/privilege matrix differ only by authenticated TRUNCATE. Owner, role attributes/memberships, policies, triggers and rows have identical before/after hashes. |
| G1-T4 actual denied operation | PASS | A password-authenticated nonsuperuser fixture login sets authenticated role and receives SQLSTATE 42501 for TRUNCATE; transaction read-only is off. Ten rows survive. |
| G1-T5 normal access | PASS | Staff SELECT/INSERT/UPDATE/DELETE and service-role insert/read/delete pass. Nonstaff row filtering and insert denial, and anon SELECT/INSERT/TRUNCATE denials remain intact. No notification triggers are installed. |
| G1-T6 alternate grant paths | PASS | PUBLIC grant fails the fixture baseline; inherited TRUNCATE causes postcondition failure and transaction rollback. No broader revoke is attempted. |
| G1-T7 drift/backout/reapply/cleanup | PASS | Exact candidate transaction rollback restores original ACL/data; repeat apply is idempotent; wrong database/marker rejected; private cluster, databases, roles, directory and sockets cleaned up. |
| G1-T8 affected regressions/integrity | PASS | 81 tests / 6 Website files, new-driver lint and Node syntax check pass; all pre-existing hashed runtime/config/harness files unchanged. |

`sql-first.json` records all 15 database checks, complete before/after ACL and permission matrices, hashes and cleanup receipt. There were no interrupted or failed stages in this G1 run. Expected negative-test denials are passing safety assertions; they were not bypassed.

Fresh Website command:

```text
node node_modules/vitest/vitest.mjs run src/app/api/leads/route.test.js src/app/api/marketing-intake/route.test.js src/lib/server/office-auth.test.js src/lib/lead-client.test.js src/lib/server/office/hot-lead.test.js src/lib/server/office/eddie-lead-search.test.js
```

Vitest emits the existing Node localStorage warning and expected simulated failure-path logs; all 81 assertions passed. Lint exited 0 without warnings. Stage logs and resource receipts are retained (Website log losslessly compressed as website-focused.log.gz). The SQL stage took 16.757 seconds, driver lint 1.245 seconds, and Website stage 1.281 seconds. SQL child-process peak RSS was 58,245,120 bytes; this is process accounting, not total Docker-cluster memory. Host memory free was 32–34%, disk free 32 GiB, with high pre-existing swap usage recorded. No Docker failure occurred. No additional heavy stages were necessary for this SQL/devtool-only change.

Normal/strict application types, full Website suite and production build were NOT rerun for G1: no app/type/runtime/migration/dependency files changed. Prior acceptance evidence remains historical, not relabelled as fresh. These scoped checks do not certify a production rollout or all accepted I2 behaviors anew.

## Integrity and cleanup

`INTEGRITY_AND_CLEANUP.json` compares every file in BASELINE.json, including the deployment guard, cron settings, runtime source, accepted harness, migrations and locks. A fresh Docker check also confirms the owned private-cluster directory is absent after shutdown. The pre-existing QA utility container was not stopped or removed. No production records, named contacts, tasks, Ashley, Gmail incidents/history, providers or controls were accessed. No production hash comparison is claimed this turn.

## Remaining work and restrictions

Local G1 remediation: PASS recommendation, ready for owner review. Production G1: OPEN, unchanged. Actual deployed TRUNCATE entry-point reachability, complete callable-function inventory and origin of the surplus grant remain unproven. Other elevated privileges are outside this fix. A production-specific proposal would need fresh metadata preconditions, exact role/ACL dependency review, a separate authorization and bounded verification plan; this fixture script must never be installed there. Do not blindly regrant an unsafe privilege as a production backout.

I3 still needs real-identity/account/source authorization, freshness/privacy contract verification and release/source evidence. Seven Phase 2 deferrals and the five original production findings remain OPEN. Stripe stays simulated; enrichment, sending, scheduling activation, social publishing, Reddit, ad writes and monitoring stay off. Guard and crons unchanged. No pushes, merges, deployments, activation, gameplay/game-server/host changes or production actions.
