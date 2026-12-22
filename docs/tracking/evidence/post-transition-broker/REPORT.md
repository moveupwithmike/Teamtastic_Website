# Post-transition broker regression and Supabase reply check

**Recommendation: BLOCKED for the complete regression checkpoint. Restricted broker PASS under Node and Deno; original prototype replay incomplete because of local Docker access failure.** No hosted permission change, adapter installation, sending or publication is approved by these results.

## Supabase has replied — account verification requested

The fresh read-only thread check and related incoming-message search found two additional messages beyond the earlier acknowledgement:

- Automated email at 11:13:49 UTC asks the owner to link conversation SU-609013 to their Supabase account.
- Sam, explicitly identified as Supabase's AI support agent, replied at 11:21:32 UTC asking the owner to complete that earlier verification and then reply in the thread so support can continue.

This is an administrative response, **not technical guidance** on pg_net, privilege ownership or lifecycle persistence. The owner can [open the verification email](https://mail.google.com/mail/u/?authuser=accendollc%40gmail.com#all/1a29d75238c75bb4) and follow its official Supabase account-linking link. [Latest support reply](https://mail.google.com/mail/u/?authuser=accendollc%40gmail.com#all/1a29d7c35afcae0f). The exact checked messages and scope are saved in SUPPORT_CHECK.json. No link was followed, account linked, support reply sent or mailbox label changed by this work. No reply was treated as permission to change hosted data.

## Local post-transition fixture

A new devtools-only module builds the same 32-role/16-object inert permission model used by the accepted local rehearsal. In this integration fixture, anon/authenticated/service_role are the actual helper roles used by the existing broker tests. Other non-predefined roles use fictional aliases; predefined PostgreSQL roles retain native behavior. The owned bootstrap/database owner remain unchanged. This mapping difference is recorded; this is not an exact hosted ownership/role clone.

The fixture proves that 2,112 effective/grant-option booleans for existing roles match before/after explicit preservation and PUBLIC removal. It is prepared before the accepted schema/broker replay. After the restricted scenarios, both handoff roles have 132 false object/grant-option booleans, 64 denied SET-role paths to the old roles, and six actual function/table/sequence denials even when schema lookup is temporarily permitted. Failed transactions restore the exact net catalog. Both inert queues remain empty.

The verifiers add only an explicit `--post-transition` local test mode and two setup/final assertions. An offline reconstruction proves all original verifier statements/assertions remain byte-identical after those additions are removed, and their original snapshots match accepted recovery hashes. Broker SQL, permission package, adapters, driver, runtime handoff/delivery source, dependency locks and guard are unchanged. No production entrypoint imports the new fixture.

## Results

| Stage | Result | Resource/time evidence |
|---|---|---|
| Syntax + scoped ESLint | PASS before database stages | New helper and both verifiers; no dependency installation |
| Restricted broker, Node | **52/52 PASS**, cleanup true | 67.577 seconds; post-transition-broker-node.stage.json |
| Same restricted broker, Deno | **52/52 PASS**, cleanup true | 47.618 seconds; frozen cached dependencies, deny-net; post-transition-broker-deno.stage.json |
| Original prototype replay | **20 PASS, next scenario blocked**, remaining 13 planned checks unexecuted | 19.233 seconds; raw process status failed; original-prototype.json |
| Cleanup | All three helper cleanups PASS | Each records graceful stop, owned postmaster absent, exact directory/socket removal |
| Independent extra Docker cleanup probe | DEFERRED | Stopped on infrastructure instability; no extra Docker verification attempted |
| Affected standalone Deno static check | DEFERRED | Not run after infrastructure instability; no prior result relabeled fresh |
| Source/evidence reconciliation | PASS within stated scope | INTEGRITY.json and source-baseline.json |
| Git inspection/commit | BLOCKED | Worktree linkage metadata unreadable; local-git-issue.json |

The 52 restricted checks are the same 50 accepted broker cases plus two post-transition checks, replayed in two runtimes; they are not 104 unique requirements. The original replay planned 32 accepted cases plus two transition checks. Its 20 successful groups include initial transition setup and 19 original cases. One original case was interrupted and 12 original cases plus the final transition check did not run. No interrupted or unexecuted case is counted as passed.

The completed restricted replays cover fake successful handoff/receipt settlement, reply/opt-out/bounce lock orderings, concurrent workers/at-most-once behavior, identity/body/approval changes, loss/deadline/uncertainty/no-resend behavior, broker transaction proofs, wrong principal/JWT spoofing, private data/function/role denials, temporary-object/search-path attacks, RLS enforcement and conservative holds. Final restricted net permissions and queues remained unchanged under each runtime. All fixture controls ended off.

## What stopped the original replay

Its `driver socket loss before invocation causes uncertainty and no resend` scenario encountered a subprocess error: `Cannot connect to the Docker daemon at unix:///Users/moveupwithmike/.docker/run/docker.sock. Is the docker daemon running?` This is an unavailable local Docker command, not a demonstrated PostgreSQL permission denial or broker application defect. The exact point/cause of daemon unavailability remains unproven; the deliberate socket-loss test must not be blamed without evidence. Its stderr, stack, phases and fixture log are retained. No source fix, assertion relaxation, timeout increase or blind rerun was made. Subsequent owned cleanup succeeded.

The preflight engine read took 1.827 seconds; initial memory-free percentage was 31%, swap used 18,264.12 MB and disk available 24 GiB. After the interrupted stage: memory free 32%, swap used 18,977.69 MB and disk 23 GiB. These observations show heavy swap usage, not the proven cause. Database stages ran sequentially. No other container/app was stopped or Docker restarted. The existing informational Node module-format warning remains; package semantics were not changed to hide it. SQL errors from negative fixture operations are retained in the diagnostic log; they do not establish a new production bug.

## Separate Git issue

Normal Git reads fail on the worktree's commondir linkage. Directory listing reports commondir/gitdir files, but reads returned empty text; HEAD still names the expected branch. Cause is unknown. Read-only checks with explicit common-directory selection also failed. No Git metadata repair, reinitialization, checkout, pruning, commit, push or merge was attempted. Files/evidence are saved locally; **no new commit or clean-worktree confirmation is claimed**. Previously reported commit cdcb03b remains the last recorded commit, not a fresh verified HEAD. Protected source comparisons use accepted evidence hashes and pre-edit snapshots instead of pretending Git inspection passed.

## Next steps and restrictions

1. Owner completes the verification requested in Supabase's email, then replies in that support thread; no such reply is authorized/performed here.
2. Restore/confirm stable local Docker access, then resume the incomplete original prototype replay and affected static/source checks without skipping assertions. Preserve this interruption.
3. Resolve the local Git linkage issue separately before committing. Do not publish from this state.
4. Review Supabase's eventual managed-owner/lifecycle guidance and the exact hosted package. Hosted preflight/application still needs separate explicit approval.

No hosted database query/change, production migration, credentials, provider enrichment, customer sending, social publishing, Reddit/ad writes, real Stripe, scheduler activation, gameplay/server/host operation, named prospect/task/Gmail incident modification, push, merge, deployment or activation. The only external activity was the explicitly requested read-only support-email check. Vercel guard/crons unchanged. Five production safety findings and seven Phase 2 deferrals remain OPEN. This inert fixture does not test real extension hooks/workers, actual HTTP delivery, hosted TLS/pooling, Data API exposure or multi-account isolation. No full Website/types/build regression is claimed for these test-only additions.
