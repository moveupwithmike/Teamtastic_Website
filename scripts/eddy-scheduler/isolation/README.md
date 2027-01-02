# Isolated scheduler rehearsal

**Status — local only.** There is no database connection, applied migration, provider, scheduled collector or live permission change. The existing installation guard and runtime refusal remain in place. This model cannot approve a real release.

## What the test does

- The offline fixture reads only the two tagged query bodies for receipt eligibility and scheduler history in the source tree. It substitutes in-memory generated schedules, run history and receipts, fixes the clock to UTC and evaluates the SELECT statements in read-only PGlite transactions. It never executes a migration file, a dispatcher, a raw network request or a business outcome function.
- The permission model simulates evidence received from a trusted operator. It denies missing or inconsistent observations, direct application access to transport or cron, indirect access, sequence resets, receipt changes and missing owner capabilities. Only the simulated service reader can see a summary. No real role was assumed, tested or changed.
- The owner builds exactly 16 rows using the existing v1 Office contract. The reader receives an independent copy with job names, approved states, coarse failure categories, counts and times. Unknown fields, misshapen rows and replays block the model. Only the protected summary GET request is accepted. A failed worker can produce a blocked report. A missing snapshot produces an unavailable result.
- The example requires 24 continuous simulated hours plus ten minutes of observations with gaps no longer than one minute. The snapshot expires after 60 seconds. Invalid evidence, revocation, a missed observation or clock rollback resets the trust window. A real design must persist and order evidence atomically across restarts. Sampling alone cannot establish that nothing changed between observations.
- The Office integration test uses the protected server reader. No application route imports the simulator.

## Repeat offline

Use the project's installed dependencies with the same isolated @electric-sql/pglite 0.3.14 dependency as the existing guard tests. Keep test dependencies separate from production. From the website root run

```sh
node --test scripts/eddy-scheduler/guard.test.mjs scripts/eddy-scheduler/isolation/isolation.test.mjs
npm test -- isolated-snapshot.test.jsx
```

## Before considering a real rollout

1. Confirm the supported extension versions and control boundaries with the platform owner. Keep the private support draft separate from the repository. Do not weaken the current safeguards to pass an incompatible environment.
2. Inventory the invoker dependencies on cron and transport, including incident collection, launch certification and outbound readiness. Review dependent views, indirect callable routines, role inheritance, cached sessions and webhooks. Verify each required path with synthetic endpoints in an isolated project before restricting any privileges.
3. Review the [local database-side publisher](../protected/README.md) with the smallest supported privileges. Keep the scheduler definitions and raw HTTP records inaccessible to application roles. Give the service reader only a narrow, read-only summary. Retain the existing Office access controls and independent launch blockers. Never give the application the publisher capability.
4. Review both the original and repeated permission checks and the existing reader that requires direct cron access. An inherited table privilege and effective access are different. Require explicit negative access tests, including indirect access, plus independent protection of the run history. This local model is no substitute for those tests. If the platform cannot isolate the evidence, use a separate authenticated worker acknowledgement design.
5. Rehearse role denials, job continuity, stale and replayed responses, missing history, restarts, workload and rollback. Reject all uncertain evidence. Preserve the prior grant inventory and do not rerun business work to repair monitoring. Require a fresh 24-hour observation plus the grace period and separate approval before any rollout.
