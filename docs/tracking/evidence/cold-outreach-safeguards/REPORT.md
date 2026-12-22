# Local business-day scheduling and cross-campaign email cap

Recommendation: **BLOCKED — verification incomplete.** Nothing is ready for publication.

## Findings and proposed local repair

The existing finalizer uses `accepted_at + delay_minutes`. This does not establish business-day spacing or confirmed delivery. The accepted final handoff check also lacks an aggregate three-cold-email limit across campaigns. These are source-level findings; Docker failed before fresh baseline reproduction.

The new review-only SQL candidate adds an explicit calendar reader/calculator and a recipient-wide gate to the accepted preparation/final authorization checks. It counts matching prospect/mailbox histories across campaigns, deduplicates attempts/messages/drafts by receipt and holds unresolved attempts or uncertain lineage. First/final follow-up timing requires signed-webhook delivery evidence; API acceptance is insufficient. Calendar dates use the configured timezone and local dates, not 24-hour multiples. Outside-window approvals move forward rather than creating catch-up bursts.

There is **no installed calendar or history certification by default**. The fictional fixture's 3/4-business-day gaps are proposed policy examples, not new owner-approved live settings. A history review is not proof that no external contact ever occurred. The review table and its future authoritative reader require hosted compatibility/security review. No proof supplied by AI text can authorize sending.

The candidate is outside automatic migration/runtime paths. Existing runtime, handoff source, accepted SQL, dependencies and guard are unchanged. The old finalizer's stored enrollment date still needs reconciliation with the new planner after verification; the proposed final gate is intended to prevent an early transport even if an old due date is stale. This is an unfinished local package, not a complete live scheduling fix.

## Verification

- `node --check devtools/cold-outreach-safeguards/verify.mjs`: PASS, syntax only.
- Accepted source and guard comparisons: PASS; see `integrity.json`.
- Database run: **BLOCKED before initialization**, no application groups executed. Preserve `focused-1.json` unchanged.
- Planned 36 groups include weekend/observed holiday/year/leap/DST boundaries, late delivery/approval, invalid calendars, 0–3 prior touches across campaigns, receipt deduplication, duplicate identities, unresolved/legacy history, missing parent delivery, fourth-touch fake-transport denial, third-touch success, existing stop precedence, last-moment revalidation, concurrent campaigns and unauthorized roles.
- These tests are unexecuted and may themselves require corrections; no assumed PASS.
- The concurrent-candidate case currently expects both unresolved attempts held. It proves no automatic winner only after execution; it is not yet a successful concurrent-transport race test. A real locked last-allowance race and the affected accepted coordinator regression must also pass before acceptance.

The stage exited after 31.656 seconds, maximum child RSS about 91 MiB. Memory free 31%, swap used about 17 GB, disk available 32 GiB. The exact cause is not established. Docker responds to inspection, but the utility container is unhealthy with repeated health-check execution timeouts. An exact owned-root inspection also timed out at 10 seconds. This is recorded separately from application defects.

## Cleanup and recovery

Ownership initialization timed out before the helper confirmed ownership. No `initdb` or application schema stage ran. A delayed Docker exec might still have created the directory; absence is **not verified**:

`/tmp/eddy-p2c-infra-1797957026076_14a7ae`

Expected ownership token is recorded in `focused-1.json`. Once Docker is healthy, inspect that exact path, verify the token and absence of an unexpected postmaster, and remove only positively identified owned test resources. Do not reset the shared QA database, broaden cleanup or restart Docker without accounting for excluded local game containers. No cleanup success is claimed.

Next: restore local infrastructure, verify exact cleanup, execute the focused tests, fix demonstrated defects, reconcile stored scheduling and run the affected coordinator regression. Separately review the hosted permission package when Supabase responds. No heavy tests were retried or deadlines increased.

## Restrictions and disposition

Enrichment/customer sending remain off; Stripe simulated. No provider/network sender calls, hosted changes, protected/named records or tasks changed, pushes, merges, deployment or activation. Guard/crons are byte-identical. Existing five production findings and seven Phase 2 deferrals remain OPEN. This task does not certify the 50-prospect beta or authorize its budget/messages.

Candidate/status/evidence are pending uncommitted local files on the existing branch. Main is unchanged. No new branch was created. The starting worktree and local main had identical trees.

Documentation basis checked: [Supabase database functions](https://supabase.com/docs/guides/database/functions) and [changelog](https://supabase.com/changelog); no Supabase API or dependency changes were made.

## Fresh recovery preflight

See `recovery-preflight-2.json`. The engine is now unresponsive even to engine/container-list probes (12-second deadlines), despite Desktop processes and the socket being present. The host logs sampled did not establish a cause. Swap used is approximately 18 GB, disk available 28 GiB and memory free 31%. No destructive cleanup, Docker restart or test retry was attempted. Cleanup remains unverified. A restart affects excluded local game containers and needs explicit interruption approval before proceeding. All 36 application groups remain unrun; source findings and prepared candidate are unchanged.

## Owner-approved restart result — still BLOCKED

The owner authorized one Docker Desktop restart with the brief local interruption. The supported command completed with exit 0. New backend/VM processes were observed, and Desktop progressed from starting to running. Preserve the startup failure as `restart-cleanup.json`; it is not an application failure.

In `restart-cleanup-after-startup.json`, engine info answered in 4.924 seconds and container listing in 8.515 seconds. The QA DB reported healthy at that instant; game and other services had mixed/unhealthy health checks. The exact-token cleanup/disposable exec did not return within 12 seconds. `restart-cleanup-settled.json` then recorded another engine timeout. The restart did not establish stable access. No additional restart, application tests, timeout increases or broad cleanup followed.

Cleanup remains UNVERIFIED: the timed-out command might have removed the exact owned root, but absence was not confirmed. No new cluster/schema or fixture test stage resumed. All original 36 application groups remain unrun. Host memory samples and bounded local logs are retained in `restart-engine-instability.json`; resource pressure is observed but the root cause is not established. A stale-process kill or exec stream-close log is not proof of the underlying cause.

Next: investigate sustained resource/engine instability and review the impact of a bounded recovery plan before stopping any unknown/shared/game stacks. Only resume tests after stable engine responses, owned exec/read/cleanup and exact-token absence checks. The local SQL candidate still requires actual database verification and stored enrollment scheduling reconciliation. No production readiness or local application PASS is claimed.
