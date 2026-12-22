# Local Docker/Git recovery and prototype resumption

**Overall: BLOCKED. No safe complete recovery or full prototype PASS is claimed.** The accepted restricted-broker Node/Deno results remain valid for unchanged source. One newly authorized original-prototype replay failed; all evidence and cleanup were preserved.

## Git: confirmed dataless metadata, not proven lost refs

The worktree links are now readable with the expected original contents: commondir `../..`, gitdir `/private/tmp/eddy-stop-before-send/.git`, HEAD `codex/stop-before-send-20261221`, and its loose ref cdcb03b95ed6a36cbae1ac89662587596c93bd7b. The primary checkout still identifies `codex/game-show-launch`; it was not switched or edited.

Normal Git access instead fails on packed-refs. macOS lists this existing file as `hidden,compressed,dataless`, size 4,852 bytes, while reading returns zero bytes. This is concrete evidence of unavailable dataless file contents, not evidence that the correct packed refs are empty. **The zero-byte read must never be saved back as a replacement.** Initial metadata observations are in git-initial.json.

Recovery attempts were limited to the exact existing packed-refs file:

- Foundation's startDownloadingUbiquitousItemAtURL returned requested=true. It did not produce locally readable contents; this is not a completed-download claim.
- A read-only NSFileCoordinator attempt, using `.withoutChanges`, was bounded to 25 seconds and timed out. Its owned process group was terminated; result saved in git-materialization.json. No refs/history/index/config was overwritten.
- A Finder computer-control attempt failed with an unknown/expired continuation after a long tool-service delay; no Finder action or UI confirmation was obtained. No retry was made.

Git is therefore **not repaired**, and no commit or clean-worktree assertion is made. No reinitialization, ref rebuilding, packed-ref deletion, branch pruning, reset, checkout, push or merge was attempted. The prior recovery archive was verified before attempting recovery. Owner-assisted Finder download/Keep Downloaded on the existing Git metadata is the next safe materialization step; if it cannot download, resolve the file-provider/account availability before touching Git contents. Keep the original dataless file intact.

## Docker: short probes recovered, sustained verification did not

The initial local engine-info request timed out after 15 seconds. Subsequent read-only probes succeeded: Desktop status running, Unix-socket `_ping` OK in 0.506 seconds, a harmless `true` exec in the existing QA utility container in 1.111 seconds, and engine version in 2.945 seconds. No Docker restart, settings change, container stop, image prune or shared database reset was performed.

Those checks justified one bounded resumption; they did not prove sustained stability. It completed private startup, but initialization took 45.703 seconds. The full stage took 169.660 seconds and stopped during the fictional seed/reset `TRUNCATE` before the last-moment email-mutation case. Error: `QUERY_TIMEOUT: The query did not finish within query_timeout (8 seconds)`. The timeout occurred in seed at original verifier line 89, not after a failed permission assertion and not in the previously interrupted socket-loss scenario.

The cause of this new query timeout is **unproven**: resource/IO latency and lock behavior have not been distinguished. No application defect was diagnosed or fixed by changing deadlines. No assertion was weakened, case skipped, or blind database rerun performed. One should not call it solely a Docker bug merely because it occurred after earlier Docker trouble.

Host swap was 18,501.88 MB in the health snapshot and 19,180.38 MB after the stage; system-wide memory-free percentage 31%, host disk 34 GiB available afterward. A process-name/resource snapshot shows the virtualization process using substantial CPU. These observations indicate contention but do not identify the causal process or justify killing unrelated applications. The game containers share Docker, so a Desktop restart would interrupt excluded game services. **No such restart is authorized/performed under the continuing leave-game/server-alone restriction.** It needs an explicit owner exception or owner-managed maintenance window.

## Verification disposition

| Area | Result |
|---|---|
| Prior restricted Node replay | Historical 52/52 PASS; all recorded source hashes still match |
| Prior restricted Deno replay | Historical same 52/52 PASS; not relabeled fresh |
| Post-transition fixture | Unchanged helper hash; source-backed reuse check PASS |
| New original-prototype run | 19 groups PASS, one interrupted by query timeout, 14 planned groups unexecuted |
| New fixture cleanup | PASS: graceful stop, owned postmaster absent, exact owned directory/sockets removed |
| Affected standalone Deno check | Fresh PASS, 2.568 seconds, frozen dependencies/imports denied; no Docker used |
| Original runtime/broker/SQL source | Unchanged; no implementation edits this turn |
| Git operational recovery | BLOCKED by unavailable packed-refs payload |
| Full regression acceptance | BLOCKED; no superseded failure is counted as a pass |

The new run includes the initial post-transition setup group. Its 19 successful groups include 18 original cases; one original case failed and 13 original cases plus the final transition assertion did not run. Earlier original replay results remain preserved separately. The ordinary first-contact or named prospect records were never accessed.

No extra Docker tests or independent cleanup probe followed the interruption. The helper's positive cleanup evidence is retained, with no independent extra absence claim. The small cached static check was independent of Docker and ran after the database stage ended; it does not certify infrastructure stability.

## Required next steps

1. Materialize the existing Git metadata through Finder/its file provider (Download Now or Keep Downloaded); do not replace it with empty contents. If unavailable, restore provider/account access. Then recheck Git before any commit.
2. Agree a local Docker maintenance window or obtain explicit permission for a Desktop restart that briefly interrupts local game containers; no hosted systems are involved. Resource pressure may also require owner-managed app shutdowns. No unrelated app was closed here.
3. Verify owned startup and stable execution, then replay the unchanged prototype. If the seed/reset timeout recurs, collect lock/wait diagnostics to distinguish a real lock defect from resource latency; do not extend the eight-second deadline to obtain PASS.
4. Once all required results pass and Git is available, reconcile local evidence and commit only the intended test/status changes. No push/merge/deploy is authorized.

Restrictions maintained: enrichment/customer sending/social/Reddit/ad writes/scheduling not enabled; Stripe simulated; guard/crons unchanged; no hosted database calls/changes, provider activation, gameplay/server/host operation, named prospect/task/Gmail-incident modifications, push, merge or deployment. No new support message or account linking. All five production findings and seven Phase 2 deferrals OPEN. Existing recovery archives and historical evidence retained.
