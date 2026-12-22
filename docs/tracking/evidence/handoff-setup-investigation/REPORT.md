# Setup failure investigation and restricted-login design

**Investigation and review package complete. Diagnostic correction PASS; unrestricted local/hosted readiness remains BLOCKED.** No broker, role, policy or hosted change was implemented. No publishing or activation occurred.

## What happened, in plain English

The original test stopped before its first scenario. Its error wrapper kept only “subprocess: nonzero_exit” and lost the command's error details. That is a confirmed diagnostic defect. We can identify the small setup window, but cannot honestly identify the original failing command or its cause from the surviving evidence.

The local test now records the exact startup stage, exit status, bounded and credential-redacted error text, SQLSTATE when available, and preserves the original thrown error. It does not retry, ignore failures, change permissions or extend timeouts. Controlled faults show why guessing would be unsafe: denied permission, an existing database, bad authentication and a failed subprocess can all collapse to the old generic message.

A fresh regression then encountered a separate five-second connection-queue timeout in the reply-stop-first scenario, after eight successful scenarios. All three startup phases passed in that run. This is **not** a reproduction of the original pre-scenario subprocess failure. Narrow operation-phase instrumentation was added; its next complete run passed 32 scenarios. That passing run does not establish the timeout's root cause or close it. No application, adapter, driver, lock or timeout fix is justified by the present evidence.

## Evidence and results

| Check | Disposition | Evidence |
|---|---|---|
| Original early setup failure | OPEN, cause UNKNOWN; original evidence preserved | ../handoff-adapter-prototype/bounded-replay.json |
| Controlled diagnostic faults and two fresh private setup cycles | 10 PASS | controlled-faults.json |
| First new real-driver regression | FAIL: 8 PASS then reply-stop-first QUEUE_TIMEOUT; cleanup PASS | node-regression.json |
| Instrumented real-driver regression | 32 PASS; does not close earlier incidents | localize-regression.json |
| Scoped ESLint | PASS | ../handoff-coordination/setup-investigation-lint.stage.json |
| Affected Deno check, frozen lock/no imports downloaded | PASS | ../handoff-coordination/setup-investigation-types.stage.json |
| Independent absence checks for all four owned fixture roots | PASS | CLEANUP_AND_HEALTH.json |
| Runtime/helper/adapter/driver/SQL/guard integrity | PASS, unchanged from local baseline 795a8b5 | INTEGRITY.json |
| Restricted-login implementation | NOT STARTED; design only | RESTRICTED_LOGIN_DESIGN.md |

The 10 diagnostic checks cover: two independent private setup cycles; duplicate database (42P04/exit 3); denied CREATE DATABASE (42501/exit 3); wrong ephemeral password (exit 2); controlled command exit 17; wrong ownership token; only the owned private server stopped/unavailable (exit 2); exact identity recovery; and credential redaction with unchanged exception identity. Temporary fixture privileges and server state were restored before owned cleanup. These changes existed only in fictional private clusters.

The initial regression took 62.503 seconds and the instrumented replay 76.726 seconds; peak child RSS was approximately 101 MB and 94 MB respectively. Controlled faults took 48.930 seconds. Stages ran sequentially. The instrumented setup's initdb took 28.284 seconds, slower than earlier runs, but completed. A bounded Docker version probe returned in 0.12 seconds, then 0.061 seconds at final cleanup. Final health showed 32% free memory, 11.8 GiB used swap and approximately 30 GiB available disk. Resource pressure is a plausible investigation direction, not demonstrated causation. No Docker restart, broad process termination, timeout increase or shared-database reset was performed.

## Exact changed source

- startup-diagnostics.mjs: new local-only stage/error recorder with redaction and same-error rethrow.
- investigate-setup.mjs: new isolated controlled diagnostic tests; refuses an existing evidence output path and forbids fetch/provider activity.
- verify.mjs: wraps three startup stages, records concurrency setup operation phases and a scrubbed failure stack. Existing scenario assertions, deadlines, driver, adapter and accepted handoff functions are unchanged.
- Status records and this new evidence/design package.

No new dependency or lock change. Previous prototype evidence and its manifest remain byte-identical. Their earlier Node/Deno/34-race/369-Edge results remain historical evidence against their recorded source versions; they are not relabelled as fresh verification of the edited harness. Website code, package files, migrations and runtime source did not change, so a new full Website build/regression was not warranted for this diagnostic-only change. No Deno runtime replay was repeated; affected source checking passed.

## Restricted-login recommendation — approval required

Review [the proposed design](RESTRICTED_LOGIN_DESIGN.md) before implementation. A dedicated restricted login would execute only two new private broker operations. A separate non-login, non-table-owner, non-BYPASSRLS executor would own them. The login would not directly read customer tables, mint claims, approve drafts, settle receipts or send messages. Existing SECURITY INVOKER functions remain unchanged.

This introduces a new SECURITY DEFINER boundary and executor-specific RLS/grants. It is a **proposal**, not a tested permission solution or an accepted exception. The exact dependency grants and RLS policies still need enumeration and positive/negative isolated tests. No role credential has been created. The captured schema does not prove a canonical multi-account identity boundary; the proposed scope is the established single Website pipeline only.

## What remains and next step

1. Owner review of the restricted-login design, including the new private definer boundary and local-only proof scope. No implementation until separately approved.
2. Retain both infrastructure incidents OPEN. If either recurs, stop at the recorded operation, capture sanitized subprocess/driver connection lifecycle and server health before cleanup, and investigate that evidence. A passing rerun is not resolution. If runtime readiness is required first, separately authorize a bounded connection-lifecycle diagnostic; do not keep repeating full suites or loosen deadlines.
3. After a separately approved local permission proof, hosted endpoint/TLS, session/pool identity, capacity and shared-system compatibility still need separate review/authorization. No hosted-ready claim or 50-prospect sending approval follows here.

**Recommendation: GO for design review; BLOCKED for unconditional adapter acceptance, hosted installation and activation.** The confirmed loss-of-diagnostics defect is corrected and tested; historical failure causes remain unconfirmed. All five production safety findings and seven Phase 2 deferrals remain OPEN.

Enrichment, sending, social publishing, Reddit/ad writes and scheduling remain off; Stripe simulated. Guard/crons preserved. No hosted access was performed this task: the previous hosted-control observation is historical, not a fresh comparison. Ashley/other named records, tasks, Gmail incident, gameplay, game server and host dashboard were not accessed or changed. No push, merge or deployment.
