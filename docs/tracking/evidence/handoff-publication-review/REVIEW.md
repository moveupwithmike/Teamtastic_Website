# Handoff-race publication review

Recommendation: GO for separately approved inactive source publication; NO-GO for hosted installation, worker deployment or sending activation.

## Plain-English problem and result
A reply, opt-out or hard bounce could be recorded after the sender’s last check but before it contacted the email provider. The local fix makes the supported stop writer and the sender coordinate on the same recipient lock. If the stop commits first, the sender checks again and makes no provider call. If handoff already holds the lock, a later stop waits; that is not described as an already committed stop or a recall of an email. Ambiguous attempts remain held and are not automatically resent.

## Exact source scope proposed for Git publication

| Files | Change | Runtime consequence if separately deployed |
|---|---|---|
| `supabase/functions/_shared/email.ts` | Require the cold-outreach handoff guard; preserve proved denial versus uncertain transport; combine transaction-loss and transport-timeout abort signals. | Direct uncoordinated prospecting fails closed. Other email types retain their path. |
| `supabase/functions/_shared/marketing-delivery.ts` | Prepare a one-use durable token, recheck the exact message and evidence through the coordinator, preserve uncertainty holds. | A lost/ambiguous handoff result cannot become automatic resend permission. |
| `supabase/functions/_shared/marketing-handoff.ts` | New dedicated-session contract; transaction spans provider invocation and receipt read, maximum 64KiB. | Requires verified same-session identity and lock; handles denial, aborts, rollback and closure conservatively. |
| `supabase/functions/send-approved-outreach/handler.ts` | Require an explicitly supplied coordinator before claiming/reserving drafts. | With controls off, returns the existing disabled response. If someone later enables controls without the missing adapter, fails visibly before draft claiming. |
| `supabase/tests/marketing-handoff-test.ts`, `marketing-coordination-test.ts` | Focused contract, stop-state and failure tests. | Test-only. |
| `devtools/stop-before-send/` (six files) | Fictional fixture, owned local psql adapter, baseline/current replay tools, README, frozen SQL review artifact. | No hosted adapter, production connector or automatic SQL installation. |
| `docs/tracking/evidence/stop-before-send/`, `handoff-coordination/`, this review, plus two module-status files | Original failures, local fixes, fresh review evidence and honest boundaries. | Documentation only; historical failures retained. |

The proposed SQL stays at `devtools/stop-before-send/review-artifact/prepare_marketing_email_handoff.sql`, outside auto-discovered migrations. It proposes one backend-only RLS claim table, four invoker functions with empty search paths, and two BEFORE stop-writer triggers on shared messages/suppression tables. No existing function body is replaced by that artifact. It is NOT approved for hosted application by this review.

## Compatibility and fresh verification
Current main is 8da7915cf6abbb13aaf3b3e46254e2959fff0fca. It has been merged locally into this unpublished branch. There were no runtime source conflicts. One Markdown status conflict was resolved by retaining both the new Office publication status and the local handoff findings; structured status entries also preserve both. All 12 reviewed handoff runtime/test/QA files match the original 1ff99de candidate byte for byte. Office auth matches current main. The guard and all cron definitions remain byte-identical (SHA256 d0503596a77987f2d5b0f0a2221f42ab2770f6a0126893ee05def78166f2484c).

Fresh tests: 34 isolated database/fake-sender checks PASS in 72.55 seconds; 369 Edge regressions PASS; scoped lint PASS; explicit affected Deno types PASS. Disposable private PostgreSQL resources were cleaned and fictional controls restored off; zero real provider calls. Existing historic evidence manifests remain unchanged. Stages ran individually with resource receipts. The isolated run peaked at approximately 91.4MiB child RSS. No broad Website build was needed for these Edge-only, unchanged source files; it is not represented as freshly run.

Preserved review-tool failure: the installed Deno check command rejects --cached-only. It failed before type checks; the corrected supported command passed with --frozen and --deny-import, preserving integrity and denying remote imports. No source/assertion/lock change or network permission bypass was used. Node’s module-format warning is informational; package type was not changed. Initial non-escalated swap inspection was denied; the resource-aware test stage obtained its before/after resource receipts with the necessary local permission.

## Verification sequence after explicit source-publication approval
1. Push this reviewed local candidate and open a draft source PR. Confirm the diff against fresh main contains only the listed files and status/evidence updates; keep SQL outside migrations.
2. Run all three required GitHub checks. Review exact source hashes, prior evidence preservation, Office compatibility and the guard before merging. Do not bypass a failing check.
3. Merge only after those checks pass; fast-forward the clean local main. Verify local/remote main equality and that Vercel starts no deployment. This approval would cover Git only.

## Separate gates before any hosted installation or worker release
1. Approve a read-only shared-system preflight: verify exact tables/columns, current grants/RLS, existing triggers, relevant RPC bodies and writer dependencies, including other apps using the shared messages and suppression tables. Capture a fresh rollback baseline and operating-control/protected-record hashes. Local reduced fixtures do not certify the shared schema.
2. Separately scope and implement a server-only dedicated/sticky database connection adapter. A REST RPC, transaction pool, expiring lease or cached true flag cannot hold the same recipient lock across external transport. Review credential storage, backend identity, actual lock/claim verification, transaction/lock deadlines, connection loss and pool capacity. The current psql adapter is test-only and cannot be used with hosted credentials.
3. Exercise the intended adapter with fictional data and a fake sender: both stop/sender orderings, identity/approval edits, concurrent workers, duplicate/lost tokens, before/during-call connection loss, bounded receipt reading, role denials and unchanged non-prospecting email behavior. Confirm no resource leaks or starvation of stop writers. Keep all real controls off.
4. Obtain separate approval for the exact SQL/rollback and worker release. Install only after matching the fresh preflight baseline; verify object permissions and trigger behavior. Do not bulk-redeploy other shared-helper consumers. Intended worker is send-approved-outreach; normal Website pages and other workers are outside this deployment scope.
5. Verify disabled-state behavior with zero claims/reservations/provider calls and unchanged controls/protected records. Use only a separately approved disposable fixture/fake sender to test positive transport. No live send or enrichment is part of this gate.

Rollback: keep controls off, stop the new worker and restore the captured worker version before altering database dependencies. Preserve any uncertainty/claim rows as evidence; dropping them, clearing holds or expiring a token must never authorize resend. Restore only verified baseline trigger/privilege definitions under an approved exact rollback; shared writer compatibility must be proven first. No production rollback script has been executed or represented as fully tested against the hosted schema.

## Remaining blockers and restrictions
Hosted adapter absent; shared-schema/role/trigger compatibility unverified; production timeouts/capacity unverified. Manual/global cancellation/approval/control changes are rechecked but not all serialized stop writers in this candidate. Inbound nurture and transactional cancellation are not newly certified. All five original production findings and seven Phase 2 deferrals remain OPEN. This is not authorization for the 50-prospect sending beta.

No push, PR, merge to main, deployment, SQL application, hosted read/write, provider action or named-record/task/Gmail change occurred during this review. Enrichment, sending, social publishing, Reddit/ad writes and scheduler activation remain off; Stripe simulated. Gameplay, game server and host dashboard excluded. The separately completed Office change remains intact.

Readable fresh logs have trailing blank lines normalized for Git; exact raw outputs are retained losslessly in matching .original.gz archives. No failure output or assertion was removed.

Diff-review note: the full candidate versus main retains four pre-existing trailing-blank-line warnings in original coordination-contracts.log, handoff-coordination/edge-regression.log, stop-before-send/edge-regression.log and handoff-unit-final.log. Those historical outputs remain byte-identical to their accepted integrity manifests. The new review patch passes staged diff checking. These are log-format warnings, not application/test failures; no runtime source warning was waived.
