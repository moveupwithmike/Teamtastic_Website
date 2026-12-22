# Connection recovery and completed restricted-login verification

**PASS for the approved local restricted-login proof. Hosted installation, deployment and sending remain NO-GO.** All 50 restricted-login scenarios pass under Node and Deno; all 32 original prototype scenarios pass with the corrected local driver. Cleanup and affected checks pass. No hosted access, push, merge, deployment or activation occurred.

## What caused the controlled timeout

The local driver used a lazy connection pool. Its five-second queue/connect timers started when the first query requested a connection, but the custom Docker socket factory then ran additional ownership-verification subprocesses inside that same budget. A slow ownership check could therefore produce QUEUE_TIMEOUT even with no leased connection or busy database query.

The bounded pre-fix diagnostic deliberately delayed that ownership check. It recorded a timeout after 5,012 ms with zero leased connections. Pool/connect lifecycle events identify startup rather than a held application lease. The ordinary cold control succeeded in 374 ms. The original driver and diagnostic source used for this reproduction are preserved as pre-fix-*.mjs.txt; their instrumentation added timings only, not a behavioral workaround.

A second demonstrated lifecycle defect appeared in the same trace: driver_close_finished at elapsed 14,232 ms was followed by docker_pipe_created at 15,445 ms. An asynchronous ownership check could complete after closure and still start a new Docker pipe. The library immediately destroyed it in that run, but creating it after close was a real local lifecycle bug.

These are controlled, demonstrated causes—not conclusions drawn from a passing rerun. They do **not** reconstruct the missing stderr of the original pre-scenario subprocess incident or prove the trigger of every historical timeout. Those historical attribution gaps remain explicitly OPEN. No evidence establishes an OOM kill, stopped Docker daemon, bad production credentials or a broker permission defect.

## Narrow local fixes

Only devtools/handoff-adapter-prototype/owned-driver.mjs changes connection behavior:

1. Ownership-verify and prepare the first private pipe before constructing the lazy pool. Slow local ownership subprocesses are setup work, separate from waiting for a database connection lease. The first actual connection still performs normal PostgreSQL authentication. There is no reuse of a cached approval, classification or prospect fact.
2. Guard socket creation before and after asynchronous ownership checks with the driver's closed state. A delayed reconnect cannot spawn a pipe after closure.
3. Make close idempotent and clean sockets/children in finally even if pool shutdown errors. Add optional safe timing events; no SQL text, parameters, passwords or provider credentials are logged.

Ownership checks were not removed or weakened. Every new/replacement pipe is ownership-verified. Reconnects retain their existing fail-closed bounds. Connection and queue limits remain **5 seconds**, query backstop **8 seconds**, cancellation **1 second**, and existing adapter lock/transaction/handoff deadlines are unchanged. No dependency, lockfile, application worker, SQL permission package, broker policy or production configuration was changed.

The new diagnose-connection.mjs uses one independent owned fictional cluster, a cold connection, a deliberate ownership delay and a barrier-controlled close-during-reconnect. It traps fetch, records sanitized pool/handshake phases, refuses existing output paths and cleans only its owned cluster. No provider activity or live composer integration.

## Fresh verification

| Stage | Result | Evidence |
|---|---|---|
| Pre-fix controlled diagnostic | 2 diagnostic assertions PASS, demonstrating the old failure/late-start behavior; 18.616s | diagnostic-initial.json |
| Fixed controlled diagnostic | 3 PASS; 21.389s | diagnostic-fixed.json |
| Restricted login under Node | 50 PASS; 44.586s; ~100.1 MB peak child RSS | restricted-node.json |
| Same scenarios under Deno | 50 PASS; 58.837s; ~70.7 MB; frozen cached dependencies and network denied | restricted-deno.json |
| Original prototype regression | 32 PASS; 40.212s; ~98.2 MB; assertions/source unchanged | original-prototype.json |
| Scoped ESLint | PASS; 2.898s | ../handoff-coordination/connection-recovery-lint.stage.json |
| Affected Deno source check | PASS; 1.120s; frozen lock and imports denied | ../handoff-coordination/connection-recovery-types.stage.json |
| Cleanup | All five new owned fixture roots independently absent; every run cleanup true | CLEANUP_AND_HEALTH.json |
| Source/record/control boundaries | PASS within local scope | INTEGRITY.json |

The fixed delay test measured **6,788 ms of ownership setup followed by a 107 ms query**, with the original pool limits asserted unchanged. A separate real reconnect/barrier test held ownership verification across close, then observed late_socket_refused and no new pipe after closure. This validates the fixes directly instead of hiding the timeout by enlarging limits or rerunning until green.

The 50 restricted scenarios are the same scenarios under two runtimes, not 100 unique requirements. The original 32 overlap substantially with them and are a regression replay, not 32 entirely new requirements. Stages ran sequentially with resource snapshots. No assertions were skipped; no Docker restart, shared-database reset, provider call or named-record access occurred. Final Docker probe returned in 0.053s; memory was 33% free, swap reported 11857M used and disk ~28 GiB available. Resource measurements are observations, not a proven explanation of old incidents.

## Previously blocked security checks now complete

The current unchanged SQL/broker/adapter and exact current verifier completed:

- Successful fake transport and fixture receipt/history settlement through the existing server path; restricted login cannot prepare claims, approve drafts or settle receipts itself.
- Real reply/opt-out/bounce lock orderings, normalized update paths, at-most-once execution, connection-loss/deadline/oversized-receipt holds and no-resend behavior.
- Denied direct customer/private table reads and writes; denied role/session escalation, function replacement, claim minting and receipt settlement. Fixture originals/approvals/history/task/control hashes remain unchanged around denied operations.
- Wrong/missing token, wrong attempt, changed body/sender, wrong campaign/prospect/source state, malformed input and wrong expected database conservatively hold.
- No transaction proof before authorization; another connection using its own valid transaction identity cannot borrow it; committed proof cannot be reused even after manually reacquiring the advisory lock. Return data contains only decision/backend/transaction identifiers.
- Wrong session principal is denied inside the definer function even after a fixture administrator intentionally grants entry and the caller sets a spoofed JWT GUC. Temporary grant restored afterward.
- Temporary-object/search-path attacks cannot redirect the broker. An executor RLS denial produces uncertainty without fallback; restoring the policy permits the exact valid operation.
- Anonymous/authenticated SQL access to the private schema/functions/state is denied. This is not a hosted HTTP/Data API test.
- Exact existing function bodies/owners, pre-existing ACLs and policies remain preserved except the explicit reviewed executor grants/policies. Final catalog equals the installed baseline. Fictional controls end off; no gameplay rows are created.

Dedicated login/executor have no operational membership or SET ROLE path to broader roles, no superuser/BYPASSRLS and no protected-table ownership. PostgreSQL's trusted fixture installer retains automatic ADMIN membership over the roles it created, with SET and INHERIT both false; this is recorded explicitly rather than described as no membership anywhere. No such authority is granted to the connection login. New private transaction bookkeeping and internal executor grants remain exactly the reviewed local implementation.

## Integrity and remaining limits

INTEGRITY.json verifies current runtime source, SQL review artifact, permission package, broker adapter/verifier, original prototype verifier/schema and ownership helper against local baseline 17b05bd. Only the test driver, new diagnostic, README, evidence and status records change. All final replay source hashes match current bytes. Earlier failure evidence and its manifests remain byte-identical; their historical source hashes are not rewritten to match the new driver.

The accepted coordinator/worker/email source and Website package/migration files are unchanged, so a full Website build/regression was not repeated. Earlier accepted Website/Edge evidence remains historical. The affected source checks and actual database/driver/race regressions above are fresh. The informational Node module-format warning remains; no package behavior was changed to suppress it.

**Remaining, outside this local PASS:** exact hosted role/grant/RLS and shared-schema preflight, endpoint/TLS and session/pool identity, global capacity/resource controls, deployment/rollback package, private binding retention, hosted Data API exposure and broader shared-writer/cancellation review. The role's internal reads remain broader than ideal because the unchanged legacy SELECT-* and invoker views require them. Default PostgreSQL builtin/catalog/TEMP/CONNECT access is not a SQL firewall. Multi-account isolation has not been invented: scope is the single established Website pipeline only.

The original unlogged setup incident and attribution of historical timeouts remain unresolved historical incidents. The two demonstrated driver mechanisms are fixed and directly tested. No current failing restricted-login scenario remains. All **five production safety findings and seven Phase 2 deferrals remain OPEN**; no claim that the 50-prospect sending beta is activated or approved.

## Disposition

Local verification is complete and ready for owner review. Any hosted preparation/application must be separately scoped and authorized. Enrichment, sending, social publishing, Reddit/ad writes and scheduling remain OFF, Stripe simulated, deployment guard/crons byte-identical. Ashley/other named records, tasks and Gmail incident remain untouched. Gameplay, game server and host dashboard excluded. No production hashes were freshly queried; no production data or controls were changed. No push, merge, deployment or activation.
