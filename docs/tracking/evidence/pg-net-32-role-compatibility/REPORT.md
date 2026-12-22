# Isolated 32-role permission compatibility

**Recommendation: BLOCKED — infrastructure verification incomplete. No permission test passed or failed.**

The owner authorized isolated compatibility tests while waiting for Supabase. We prepared an inert local ACL model and attempted one database run. Private cluster initialization timed out before database creation, modeled-role setup or the first assertion. The runner exited nonzero after 70.296 seconds. It did not modify a shared database or invoke pg_net, providers, jobs, triggers or business operations. No database rerun was attempted after instability.

## What was prepared, not verified

| Required behavior | Current evidence/disposition |
|---|---|
| Represent 32 captured roles and 22 membership flags | Implemented in test harness; database verification BLOCKED |
| Preserve access across 16 objects | 512 role/object pairs and 2,112 effective/grant-option booleans planned; BLOCKED |
| Preserve role attributes, owners, original direct grants, source hashes, RLS and memberships | Catalog and exact ACL delta assertions prepared; BLOCKED |
| Preserve membership/SET implications | 1,024 MEMBER/USAGE/SET triples planned; BLOCKED |
| Deny login, executor and a future unapproved role | 198 object/grant-option denials, 96 SET-role denials and 15 actual SQL denials planned; BLOCKED |
| Fail closed on roster, overload, ACL, body, membership or attribute drift | Six mutation/rollback scenarios prepared; BLOCKED |
| Atomic failure rollback after preservation grants and PUBLIC removal | Injected exception and exact state comparison prepared; BLOCKED |
| Differential rollback, including drift refusal | Prepared; BLOCKED |
| Preserve fixture queues and prevent network requests | Inert stand-ins only, no real pg_net; setup never reached; no network calls |
| Platform lifecycle/upgrade persistence | Not modeled; awaiting Supabase technical guidance |
| Post-transition broker regression (Stage C) | Not run; depends on successful permission-model verification |

Routine signatures and the proposed privilege surface come from the frozen metadata inventory. All twelve routines are dummy SECURITY INVOKER functions returning zero; the two tables have fictional empty schemas, and the sequence is local. This is an ACL model, **not** a functional pg_net compatibility test. It neither installs the extension nor proves compatibility of its managed hooks, worker, real bodies, source types or extension lifecycle.

Captured non-predefined roles use fictional aliases so the private bootstrap superuser and installer stay intact. Native `pg_*` roles retain PostgreSQL semantics. Native built-in membership grantors differ from hosted; the harness checks membership flags/reachability, not an identical hosted grantor replay. Only the four captured role attributes (login, superuser, bypass-RLS, inherit) are modeled. This limitation must remain in any eventual PASS.

Rollback tests remove only the fictional future roles before restoring PUBLIC. Restoring PUBLIC would otherwise restore their object privileges even if they were NOLOGIN; a hosted rollback requires separately reviewed quarantine, not a claim that NOLOGIN removes privileges.

## Failure and resource evidence

[Original run](run-1.json), [stage/resource measurements](../handoff-coordination/pg-net-32-role-run-1.stage.json), and [raw stage log](../handoff-coordination/pg-net-32-role-run-1.log) are retained unchanged.

- Owned-directory setup completed in 11.122 seconds.
- `initdb_scram` timed out after 48.010 seconds, before any `postgres_start` stage.
- The helper's first cleanup attempt timed out; no success was assumed.
- System-wide memory-free percentage was 30% before / 31% after. Swap used was 16,326.19 MB before / 16,744.44 MB after. Disk available was 22 GiB / 21 GiB (95% used).
- These observations establish resource pressure, not the exact cause of the initdb timeout. No application defect, SQL permission defect, disk-full error or daemon failure was established.

The original runner's generic status says FAIL. This is the preserved raw process result, **not a failed permission assertion**. The reconciled assessment is BLOCKED because no assertion executed. The current harness labels an infrastructure timeout BLOCKED; it has not been rerun against Docker. [Executed source snapshot](run-1-source.mjs.snapshot) preserves the pre-classification version; the change did not weaken any assertion, test deadline or safety gate.

## Cleanup and one confirmed local harness defect

[First bounded cleanup check](cleanup-check.json) refused cleanup. Inspection showed that its process predicate could match its own `awk` command. This was a test-tool defect, not a permission or PostgreSQL defect.

The corrected predicate considers initializer/server processes (`initdb`, `postgres`, `pg_ctl`). An offline test proves that it ignores its own shell/awk, blocks an owned initdb, and blocks an owned postgres. It does not kill processes, restart Docker, delete other clusters or change timeouts. A second, cleanup-only attempt [passed](cleanup-check-2.json): owner token matched, no postmaster PID or matching initializer/server existed, and the exact owned root was removed and verified absent. No database tests were retried. No reusable credential was saved; fixture-local ephemeral credential material was removed with that root.

Node syntax checks for both new scripts and targeted ESLint passed. No full Website regression, type/build result or database acceptance is claimed for this interrupted stage; no Website runtime source changed.

## Restrictions and integrity

The captured baseline/proposal, existing helper and Vercel configuration remain unchanged; see the new integrity manifest. No fresh hosted query was made, so this is not a fresh production record/control comparison. No production grant, role, data, task, named prospect, Gmail incident, schedule or setting was modified. No provider connections/actions, enrichment, customer sending, social publishing, Reddit/ad writes, real Stripe, gameplay/game-server/host operation, push, merge or deployment. The deployment guard/crons remain intact. All five production findings and seven Phase 2 deferrals remain OPEN.

## Next concrete step

Stabilize local Docker/resource pressure before creating a new test fixture. Reclaim resources through owner-managed applications if needed; do not infer that a running Docker UI proves stable database initialization. Resume this same prepared harness with a new unused evidence path, beginning at initialization and then the first assertion. Preserve this failure and cleanup evidence; do not increase deadlines or label the matrix PASS without executing it. If instability recurs, stop again.

After a successful local matrix, complete the separately identified broker regression and reconcile managed-owner authority/lifecycle guidance from Supabase ticket SU-609013. Hosted remediation/login installation remains NO-GO pending that work and explicit owner approval. This checkpoint authorizes no hosted action.
