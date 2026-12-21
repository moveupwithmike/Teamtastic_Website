# G1 production preflight and local package — complete for authorized scope

**Recommendation: PASS for the approved metadata-only preflight and local package tests. Production application remains NO-GO pending the gates below. G1 remains OPEN in production.**

The owner accepted local G1 commit 4f9a2cd and then approved P1 read-only production preflight and P2 local package preparation/testing. This assignment does not authorize P3/P4 application, push, merge, deployment, activation or other phases.

## What the fresh metadata establishes

- Exact project `cutcpkegxwhnafrvfbcd`, shared display name Teamtastic Games, ACTIVE_HEALTHY; selected through the approved Supabase connector project argument. Secret-free API database host/version receipt retained. Database/executor/session user are postgres; PG 17.6. No credentials collected.
- public.leads is the expected ordinary table, OID 101914, owned by postgres; executor has owner authority. RLS is enabled, FORCE RLS false, no target inheritance/partitions. Current metadata is a baseline, not proof of policy/function semantics.
- One direct authenticated TRUNCATE entry, granted by postgres without grant option, is still present and effective. Anonymous effective TRUNCATE is false; service_role/owner true. The authenticated role is not login-capable, superuser or RLS-bypassing. No direct PUBLIC TRUNCATE entry was present.
- Target ACL with grantors/options, relevant ancestry/membership paths, 40 effective-privilege cells, 45 column entries, four constraints, six indexes, two policies and 28 trigger metadata entries were captured. Default/policy/trigger/function text is retained only as digests; no raw bodies or lead values were returned.
- Matching complete normalized endpoint snapshots; a separate transaction confirms read_only on and zero target waiting locks at that instant. This is not a claim of ongoing absence of contention or protection against concurrent administrators.

**Bounds:** four operations (one project read, three read-only SQL calls), 39.184 seconds, 358 logical retained metadata rows. Projected result bytes 59307; saved pretty receipt file 121174 bytes, below 256 KiB. SQL used explicit read-only transactions, 10-second statement/1-second lock deadlines, fixed pg_catalog search path. Snapshot queries had stricter per-result 400-row/180,000-byte guards; no truncation or deadline reset. Collection ended after the final snapshot; no later hosted calls.

No application row reads/counts/hashes, task/contact/Gmail access, DML, destructive probes, business functions, notifications or permission changes. Supabase administrative metadata calls are the only hosted activity; no business-provider actions. Operating switches were not queried or changed. This is not a fresh production data/control-hash audit.

## Exact review package

- Candidate: `devtools/g1-production-package/review-artifact/20261218175923_g1_authenticated_leads_truncate.sql`
- SHA-256: `cf2e7a084547d06727b5022cd870b9ee8d948d9badbb09f22fae0a346edf5eb9`
- Intended sole privilege statement: `REVOKE TRUNCATE ON TABLE public.leads FROM authenticated;`
- `MANIFEST.json` binds the intended project, database, owner executor, relation OID, preflight input hash and candidate hash. SQL itself cannot establish the Supabase project ID; that binding must also be enforced by the later approved connector invocation and fresh target receipt.
- Candidate is outside `supabase/migrations`, all runtime imports and deployment configuration. The CLI generated its filename in an owned, unlinked /tmp workspace; that workspace was removed. No automatic migration discovery or hosted migration-ledger entry occurred.
- `post-verify.sql` is explicitly read-only; `expected-after.json` is the exact desired metadata snapshot. Offline reproducibility verifies all three against the current renderer and saved preflight.

The candidate has one transaction, short local deadlines, fixed search path and an ephemeral DO block. It compares the full fresh snapshot against the frozen baseline before the revoke and against the exact intended one-privilege delta afterward. It has no persistent helper function, broader grant/revoke, ALL, CASCADE, role/owner/policy change or application write. Errors roll the operation back. Wrong target/executor or unrelated drift stops before the revoke; an alternate effective privilege path fails the postcondition and rolls the revoke back. A repeat run after success fails the stale precondition; the future operator must reconcile read-only rather than blindly replay. This is intentionally stricter than the accepted idempotent fixture-only candidate.

## Fresh verification results

| Check | Result / limit |
| --- | --- |
| Frozen production artifact | Exact reviewed bytes/hash reproduced; refuses fictional database. It was never applied successfully against production or a cloned production schema. |
| Shared renderer with fictional baseline | 20 groups PASS in an independent owned PG17 database. Exact same guard/transaction logic; different explicit fixture metadata. |
| Baseline/identity safety | Invalid/missing metadata, expanded role authority, grant options, wrong database/executor and read-only execution fail safely. |
| Drift and atomicity | RLS, policy, column, ACL, PUBLIC and trigger drift fail; inherited effective TRUNCATE causes postcondition failure with atomic rollback. Exact candidate-body rollback restores the full fixture snapshot and ten rows. |
| Untrusted metadata | SQL-quote/dollar-delimiter test remains data and cannot change the permitted operation. |
| Narrow success | Only authenticated direct/effective TRUNCATE changes; authenticated actor then receives SQLSTATE42501 with read-only off. Staff CRUD and service capture pass; ten fixture rows preserved. |
| Post-verification and replay | Exact independent expected state accepted; incomplete/drifted receipt rejected; stale replay rejected. |
| Website regressions | 81 tests / six existing intake, lead lookup and Office-auth files PASS with mocked providers/database. |
| Lint and reproducibility | Three new local modules lint PASS; offline frozen artifact/expected state/verification-query reproduction PASS. |
| Integrity and cleanup | 856 pre-existing source/config/harness/migration files unchanged; private cluster/owned directory/sockets removed; fresh absence check PASS. QA utility container retained. |

No unexpected application/test failure or infrastructure timeout occurred. Expected denials are preserved as test assertions. Docker initdb took 37.452 seconds within its unchanged 45-second timeout; package stage 133.478 seconds. Stage resource receipts preserve memory, disk and high existing swap. Host memory free was about 31–32%, disk free 30 GiB; SQL runner child peak RSS 52,625,408 bytes (not total Docker memory). Heavy stages ran sequentially. Lint took 12.284 seconds; Website stage 4.230 seconds. Existing Node localStorage warning and deliberate mocked error-path logs are retained in losslessly compressed Website output.

No normal/strict application typecheck, full Website suite or production build was rerun: there is no application/type/dependency/runtime change. Earlier accepted results remain historical, not claimed fresh. Hosted transport/migration-ledger behavior and hosted staff workflows were not exercised. No real destructive operation, even rolled back, is permitted for verification.

## Source dependencies and remaining gates

Fresh scan of the same 343 approved Website API/server/function/migration files: no obvious direct leads TRUNCATE, generic SQL endpoint or request.sql pattern. All three patterns passed positive controls; files match their prior hashes. This is bounded lexical evidence, not proof about dynamic SQL, deployed-source identity or excluded shared systems.

1. **Shared-system dependency confirmation remains OPEN.** Owner/platform confirmation of legitimate maintenance dependencies on authenticated TRUNCATE is still required. No game/server/host inventory or behavior was read or changed. If confirmation requires excluded work, return for scope review. Local preparation/tests are complete; production readiness remains gated.
2. **Fresh change-window baseline and exact application approval remain required.** This package fails on drift. Do not regenerate expectations, widen grants or weaken assertions just to apply. A changed package needs review. A future single migration call must explicitly bind project/query hash/executor, permit its migration-ledger metadata receipt and include bounded read-only post-commit verification. The connector/ledger application path has not been run; do not claim it is tested end-to-end.
3. **Uncertain outcomes stop mutation.** A tool timeout near COMMIT requires approved read-only reconciliation, not an automatic retry. Never automatically regrant TRUNCATE or disable RLS. Production permission is unchanged now.

These are application gates, not outstanding failures in the completed fictional tests. No production G1 closure, general RPC safety, hosted I3 readiness or beta activation is claimed. The original five production findings and seven Phase2 deferrals remain OPEN; REFERENCES/TRIGGER/MAINTAIN remain outside this fix. Identity/account/source, freshness/privacy and release evidence remain separate I3 work.

Stripe simulated; enrichment, outbound, social publishing, Reddit, ad writes/monitor and scheduling activation remain restricted. Tasks, Ashley and Gmail unchanged and unaccessed; deployment guard/crons unchanged. No push, merge, deployment, production application or activation. Stop for package review.
