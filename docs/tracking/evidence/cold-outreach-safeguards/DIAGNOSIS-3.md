# Bounded Docker diagnosis and safe local resource reduction

Result: **BLOCKED — application verification cannot yet resume.** No application PASS.

## What is established

The exact local Unix socket/context is correct. Direct ping returns OK and version returns 29.7.2; aggregate information/container operations and QA exec are unreliable. Containerd reports exec I/O-drain context-deadline failures. This narrows the failing path; it does not establish a single root cause.

The host is actively paging/compressing memory: the short sampled interval measured roughly 14 MiB/s swap-in, 587 MiB/s decompression and 678 MiB/s compression (see summary for exact calculated rates). About 18 GB swap is allocated; disk is not full (approximately 25 GiB available). The rates are a short observation, not a sustained benchmark or proof that memory alone caused the stall.

## Reversible change completed

Two exact isolated Website traffic projects retained 14 running containers after their temporary source folders were deleted:

- `teamtastic-traffic-961-68a9ac88`, created December 18.
- `teamtastic-traffic-961-fe2d1db7`, created November 30.

Every container's project and workdir labels was checked, the workdirs were absent, and no active process referenced either path. The stop inventory preserves exact IDs, original labels/running state/restart policy. All 14 are independently confirmed exited in `orphan-fixture-final-states.json`. All data mounts remain; no container or volume was removed. No game container, QA utility DB or unrelated app was stopped.

Some stop responses timed out. Those failures are preserved, not reclassified as successful API responses. Independent later metadata proves the actual stops. Eight fixtures exited with code 137 after the bounded shutdown grace; retained databases may need normal crash recovery if subsequently restored. A pause attempt returned that the target database was already stopped; no pause was applied.

No automatic restoration was attempted because it would reintroduce load. Exact restoration inventory is retained; any future start needs its own scope review to avoid activating old local services unintentionally.

## Still blocked

After all 14 stops were confirmed, the exact token-checked cleanup/owned-exec probe again exceeded 10 seconds. The prior root `/tmp/eddy-p2c-infra-1797957026076_14a7ae` may or may not have been removed by a delayed request. **Cleanup is unverified.** No database/schema/application stage resumed. The original 36 planned test groups remain unrun, and the SQL candidate remains unverified and uncommitted.

No assertions, test timeouts or accepted helper/driver code changed. The accepted runtime, handoff SQL, guard and candidate hashes still match the preserved baseline. No new application defect is claimed from these infrastructure failures.

## Next proposed bounded recovery

The prior restart occurred before these orphan workloads were removed. A controlled restart now would test materially different reduced-load conditions and clear stuck runtime state. It would briefly interrupt local game containers again, so explicit interruption approval is needed; no restart was performed this turn.

After an approved restart: verify the orphan stacks remain stopped, game containers return to running without exercising gameplay, two fast owned QA exec responses, token-matching exact cleanup and absence. Only then run the focused scheduling/cap tests sequentially, retaining failures. If runtime stalls return, stop; do not loop restarts, prune data or increase test deadlines.

Sending/enrichment remain off; guard/crons unchanged. No hosted changes, pushes, merges, deployment, activation, unrelated app termination, broad cache prune or data deletion.
