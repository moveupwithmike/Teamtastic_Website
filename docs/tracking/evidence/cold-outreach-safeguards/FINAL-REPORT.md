# Reduced-load recovery and focused verification

**Local calendar/final-gate checks: PASS. Whole scheduling module: PARTIAL. No production approval.**

## Recovery and cleanup

The owner approved a reduced-load Desktop restart and its brief local game interruption. The restart completed. All 14 previously stopped orphan Website fixture containers remained stopped, retaining their containers, data mounts and configuration. No further unrelated service stop, prune or data removal occurred.

The old uncertain root was found absent. A disposable token/read/remove probe and second owned exec succeeded. After all tests, a separate command independently verified absence of **all seven exact roots** in the preserved run evidence, plus the disposable stability directory. Accepted helper cleanup is true for every run that created a new cluster. The old initialization-timeout record remains unchanged; fresh absence evidence resolves its current cleanup uncertainty without pretending the original cleanup succeeded.

Final passive health checks show QA and game services running with all available health checks healthy. Gameplay was not exercised or modified. These are local container-health observations, not application certification.

## Results

| Verification | Result | Evidence |
|---|---|---|
| Focused calculator, cap, holds, permissions and overlapping last-allowance race | **38/38 PASS** | `focused-6.json` |
| Accepted full-schema coordinator regression with the additional cadence gate | **32/32 PASS** | `full-schema-regression.json` |
| Scoped ESLint | PASS | `../handoff-coordination/cadence-lint.stage.json` |
| Deno entrypoint/dependency type check, frozen lock, remote imports disabled | PASS | `../handoff-coordination/cadence-deno-check-supported.stage.json` |
| Node syntax | PASS | Both changed verifier entrypoints checked |
| Independent exact-root absence and final service health | PASS | `final-cleanup-and-health.json` |
| Runtime/helper/driver/guard source integrity | PASS | `FINAL-INTEGRITY.json` |

The final focused stage took 8.295 seconds (about 93 MiB maximum child RSS), and the schema regression 21.276 seconds (about 94 MiB). Heavy stages ran sequentially, with before/after memory, swap and disk observations in their stage receipts. Earlier runs were slower during recovery and remain recorded. Final exact-root and service-list reads each completed in about 0.08 seconds. Swap remains high; stable bounded execution, not swap allocation alone, established local recovery. Monitor resource load before future heavy stages.

Normal/strict whole-Website type checks, a full Website suite and Webpack build were not rerun: runtime/Next code and dependencies did not change. This is a focused local SQL/test-package assessment, not a new whole-Website release certificate.

## Demonstrated behavior

- Weekends, supplied observed holidays, year/leap boundaries, daylight-saving changes, exclusive window ends, late approvals and late parent delivery calculate forward correctly.
- Missing policy, unknown timezone, exhausted coverage, expired/missing history review and missing confirmed delivery hold.
- Zero, one and two prior cold touches permit an otherwise eligible next candidate; three prior touches deny a fourth. Historical campaign IDs differ in these fixtures.
- An approved unsent draft is not treated as delivered. A provider-accepted message still consumes an allowance but does not supply a confirmed-delivery anchor.
- Attempt/history/draft copies sharing a receipt are deduplicated. Duplicate prospect records sharing the normalized mailbox cannot restart the allowance. Existing recipient-snapshot and enrollment-identity denials are preserved.
- Two pending candidates both hold conservatively. In a separate real overlapping two-worker test, a third-touch fake transport is in flight while another worker is denied; exactly one fake call occurs and total cold history remains three.
- Missing/legacy lineage, unresolved attempts, bounce evidence and changed final history checks hold. Suppression/approval/identity checks remain in force.
- A warmed PL/pgSQL caller cannot bypass the newly added cap.
- The unchanged accepted coordinator regressions still pass stop-first/handoff-first lock ordering, at-most-once behavior, connection loss, uncertain/no-resend recovery, receipt bounds, queue bounds, actual deadlock rollback, stop-writer updates, restricted-role and guest denials.

The overlapping worker race uses one currently active campaign and prior history from other campaigns. The accepted system permits only one configured active campaign; no test weakened that rule to simulate two simultaneously active campaigns.

## Defects and test corrections

Failures remain preserved rather than overwritten:

1. `focused-1.json`: infrastructure timeout before schema/tests; no application result.
2. `focused-2.json`: 12 passing groups, then SQLSTATE 42P01 from qualifying a local recipient variable as a relation. Fixed the actual review function to use unambiguous `v_recipient`; later tests pass.
3. `focused-3.json`: 13 passing groups, then a fictional fixture embedded JavaScript `new Date(...)` as SQL text. Corrected the tagged-template timestamp parameter; no application contract change.
4. `focused-4.json`: 17 passing groups, then the duplicate-contact fixture correctly failed the existing enrollment ownership check. The final fixture explicitly verifies both snapshot and foreign-enrollment denials before testing a valid new-contact attempt's shared cap. No identity checks were relaxed.
5. `focused-5.json`: 37/37 PASS. The final 38-group run adds the actual overlapping last-allowance race.
6. Initial Deno check invocation rejected unsupported `--cached-only` before checking code. Its receipt is retained. Installed CLI help was read; the supported frozen/no-remote/deny-import command passes. No dependency integrity check was disabled.

Existing Node typeless-module reparsing warnings remain informational. Package module type was not changed to hide them.

## What remains

**Do not label the whole business-day scheduling module complete.** The new local calculator and last-handoff gate pass, but the runtime finalizer still saves `accepted_at + delay_minutes` for enrollment next-action dates. The gate prevents an early fake handoff in the tested scope; persistent next-date calculation/refresh after confirmed delivery is not integrated yet.

Next local work: replace/reconcile that legacy stored-date path and verify delivery, delayed delivery, late approval, stopped enrollment and third-email completion transitions. Then review the exact inactive publication package. Reviewed live calendar/cadence, authoritative fresh history coverage, current shared-schema/restricted-login permissions, Supabase connection guidance and separate hosted/publication authorization remain prerequisites. Neither fictional fixture reviews nor these tests authorize outreach.

All five production findings and seven Phase 2 deferrals remain OPEN. No live sender/provider tests, enrichment, historical backfill, named-record/task modifications, Stripe transactions, scheduler activation or broader beta acceptance occurred.

## Scope and Git

Source scope is the new local SQL/test package and an opt-in `--cadence` fixture mode in the existing devtools verifier. Existing runtime, driver/helper, migrations, dependency locks, game/server/host source and guard/crons are unchanged. Canonical status/evidence updated locally. No new branch, commit, push, merge, deployment or activation. Work remains uncommitted on the existing QA branch; main is untouched.
