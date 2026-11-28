# Website reply, proposal and owner-screen recovery

Assessment date: November 22, 2026. Final Website deployment: `dpl_62bAoi1chbJ2DgQdLkkmbxJvD1Fw`.

The current table is [EDDY_MODULE_ASSESSMENT.md](../../EDDY_MODULE_ASSESSMENT.md). It now records 22 Working, 6 Partial, 9 Off, 2 Setup missing, 10 Not reassessed and 1 Pending.

## What changed

1. Website reply sending previously tried to write a nonexistent `messages.metadata` column and ignored history-write failures. It now saves the message, sent revision and final response state atomically. It binds the provider receipt to the approved content and recipient. Approval-history failure stops the send; accepted emails needing history repair get a distinct recovery state and owner task. Recovery never sends again.
2. Proposal finalization previously allowed a provider receipt belonging to another recipient and did not enforce approved content. It now rejects both cases. The owner repair task now uses an ordinary insert, compatible with the existing partial unique fingerprint index. Successful finalization closes only its matching repair task. Existing service-only permissions remain in force.
3. Core Website Office dashboard, activity, My work and reply queries now expose load failures instead of displaying empty queues or false zero totals. Optional-panel coverage is still incomplete, so M44 remains Partial.

## Test results

| Check | Result and limit |
|---|---|
| Final automated suite | 586 tests across 88 files; clean exit. Real providers mocked in this suite. |
| Types, scoped lint, production build | Passed. Final deployment built successfully and was promoted after verification. |
| Connected reply regression | Old schema mismatch reproduced; atomic writes, replay, receipt/content conflicts, late-failure rollback and browser denial passed. All fixtures rolled back. |
| Connected proposal regression | Before the fix, the receipt-conflict assertion failed. After the fix, receipt/content binding, replay, browser denial and matching-task cleanup passed. Candidate and installed checks passed; fixtures rolled back. |
| Signed-in reply approval | Owner-approved QA reply sent through the live Website Office button. Gmail receipt, delivered database status and generated/approved/sent revision history confirmed. |
| Proposal delivery | Actual Website action and shared email helper sent exactly one owner-approved QA proposal through real database functions and Resend. A repeated action was rejected without another provider call. The harness used a narrow SQL adapter over the existing management connection and supplied the authorized owner action context. A fresh browser proposal click was not tested. |
| Payment boundary | Proposal used `https://example.invalid/no-payment`. No payment request or payable link was created. No Stripe provider operation. |
| Owner pages | Signed-in response, command-center, activity and My work pages loaded. Previously deferred organic review also loaded, with research/scoring/drafting off. No Game/Host tab was operated. |
| Public site after final promotion | 106 public pages and seven access/API boundaries passed. |
| Record classification | QA lead, prospect and deal remain `test_qa`; excluded from production reporting. Two QA messages are recorded as delivered. |
| Controls | Reply/proposal sender restored to false. Outbound mode off; prospecting, nurture, sequences, phase4 marketing email, social and ads false throughout. |
| Shared database advisories | Security counts unchanged at 127; health advisories empty. This is not a full shared-database security certification. |

The owned inbox is `accendollc+eddy-intake-1121@gmail.com`. The two approved messages request no payment, booking or customer action. Gmail searches observed both in INBOX. The screenshot below records the Website reply acceptance result; inbox proof is in `gmail-owned-inbox-receipts.json`.

![Website reply accepted and recorded](reply-accepted.jpg)

## Scope and operational notes

Eight Website runtime files and five associated test files differ from the verified video/voice baseline; see `source-diff.json`. Database migrations `20261122223529` and `20261122230201` touch only Website reply/proposal finalization and response status. No dependencies, hosting configuration, workers, Game App or Host dashboard were changed in this batch.

An initial local harness stopped before data changes or sends: the local legacy Supabase key is disabled. Automatic review rejected a broad production-environment export because it would expose more credentials than this task needed. No export occurred. The safer tests used the existing signed-in website and a narrow existing management connection; no production secrets were downloaded. The archived proposal harness is evidence only (`.js.txt`) and is excluded from the regular test runner. Do not run it as an unattended email test.

Remaining Partial modules: M32 payment-provider proof stays simulated by instruction; M33 Game/Host event delivery stays excluded; M44 optional owner panels need further coverage; M45 needs completed-worker evidence beyond selected successful SQL invocations; M49 needs broader Website data/retention review; M50 needs the remaining connection/dependency review and owner launch sign-off. No record retention purge or shared access expansion was performed.
