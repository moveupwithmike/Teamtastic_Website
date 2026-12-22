# Resumed isolated 32-role permission compatibility

**Recommendation: PASS for the approved isolated ACL-model scope. Hosted remediation and handoff installation remain NO-GO.**

All 18 final check groups passed. These are tests of a proposed permission-preservation transaction against inert local objects, not hosted changes, real pg_net execution or activation approval. The earlier initialization timeout and both local harness failures are retained, not erased or classified as passing reruns.

## Docker and resources

The [bounded preflight](preflight.json) confirmed a local Unix Docker socket, Docker engine 29.7.2, eight assigned CPUs and approximately 7.75 GiB assigned memory. Context lookup took 0.033 seconds, engine information 1.742 seconds, and execution in the utility container 0.215 seconds. The Docker filesystem had 372 GiB available; host disk initially had 26 GiB available, up from 21 GiB in the interrupted session. Host swap use was still high at 12,526.75 MB, but below the earlier 16,744.44 MB. Initial memory-free percentage was 33%.

No Docker restart, resource-setting change, unrelated container stop, app shutdown, cache purge, timeout increase or broad cleanup was needed or attempted. No exact cause of the earlier initdb timeout is claimed. This session's first isolated initialization completed in 5.634 seconds instead of timing out. All three runs initialized, started and cleaned up successfully; no infrastructure timeout recurred.

Stages ran sequentially with existing deadlines and the allowlisted environment. Each stage records memory, swap, disk and process RSS before/after. Final resources: 31% memory free, 13,481.38 MB swap used and 25 GiB host disk available. These are still constrained resources; no claim of general machine-health certification is made. The final database stage took 61.242 seconds; all three database stages totaled 113.475 seconds.

## Preserved failures and demonstrated fixes

| Run | Result | Finding and action |
|---|---|---|
| [Original attempt](../pg-net-32-role-compatibility/run-1.json) | Infrastructure BLOCKED | Initialization timed out before assertions. Preserved unchanged; recovery is demonstrated by the new successful starts, not retroactive attribution. |
| [Resumption 1](run-1.json), 24.711 seconds | FAIL, cleanup PASS | Effective permissions matched, but the dummy functions used implicit default EXECUTE. The captured hosted inventory has explicit PUBLIC function ACLs, so the fixture had only 20 explicit PUBLIC entries instead of 32. Materialized all twelve exact function grants and added an early 32-entry fixture assertion. No assertion was removed or count lowered. |
| [Resumption 2](run-2.json), 27.522 seconds | FAIL, cleanup PASS | Sixteen groups passed, including all access, denials and rollback drift. PostgreSQL restored identical grants in a different ACL-array order. The final raw-string assertion rejected ordering, not a permission difference. |
| [Resumption 3](run-3.json), 61.242 seconds | **PASS, 18 groups; cleanup PASS** | The rollback comparison requires the complete sorted grantor/grantee/object/privilege/grant-option entries, all non-ACL catalog fields, the entire effective/grant-option matrix and membership reachability. Raw snapshots/order differences remain in evidence. Strict raw fingerprint drift guards and failed-transaction equality assertions remain unchanged. |

The second fix addresses comparison semantics, not a weaker permission guarantee. PostgreSQL ACL array ordering does not grant authority. No direct-grant cycling, catalog writes, owner changes during transition, or permission loss was introduced to force a byte-identical serialization. Canonical comparison includes every ACL field, including original grantor and grant option; it cannot hide a missing, added or changed entry. The final evidence records `raw_acl_order_changed=true` alongside the complete before/restored catalogs. The three executed source snapshots preserve exactly which harness version each result used.

## Final coverage

| Requirement | Final verified result |
|---|---|
| Captured principals and memberships | 32 modeled role profiles and all 22 membership flag tuples match the captured projection. |
| Existing access compatibility | 32 roles × 16 objects = 512 role/object pairs; **2,112 effective/grant-option booleans unchanged**. Includes schema CREATE/USAGE, twelve routine EXECUTEs, all eight privileges on each table, and three sequence privileges. |
| Role reachability | 1,024 MEMBER/USAGE/SET triples unchanged; full local attributes and memberships unchanged by the transition. |
| Exact intended ACL delta | 987 explicit preservation entries added to frozen existing roles; 32 PUBLIC privilege entries removed across 16 objects. Original direct grants retained; no new grant options or unapproved grantees. |
| Owners and definitions | Owners, inert routine definition hashes, RLS flags, local role attributes and database owner unchanged by the transition. |
| Existing callers | All 32 roles can execute the inert non-HTTP helper and read an empty fictional queue. No real HTTP-named function was executed. |
| Future role denial | `eddy_handoff_login`, `eddy_handoff_executor` and a future unapproved role: all **198 object/grant-option booleans false**; all 96 SET-role checks false. |
| Actual negative SQL | Fifteen expected permission denials across schema lookup, function execution, direct table read, sequence access and role switching. Object denials tested separately with temporary schema USAGE, then transaction rollback. |
| Drift guards | Role roster, added routine overload, ACL, routine body, membership and role attribute changes each fail closed before transition; exact raw state restored. |
| Atomicity | Injected failure after preservation grants and PUBLIC removals restores the complete original catalog and permissions. |
| Differential rollback | Drift refuses rollback without partial restoration. Successful inverse restores original complete ACL entry sets, owners, definitions, role data, grant options and effective permissions. |
| Fixture data | Both fictional queue/response tables remain empty. No actual extension, HTTP, jobs, triggers or provider activity. |
| Cleanup | Three helper cleanups PASS; [independent verification](cleanup-verification.json) confirms all three exact owned roots absent. No shared cleanup. |
| Integrity | Frozen review inputs, helper, stage runner and Vercel guard/crons unchanged. Syntax, targeted lint, evidence reconciliation and whitespace checks pass. |

The new roles were removed before restoring PUBLIC in the local rollback exercise. Restoring PUBLIC would otherwise restore their object rights even if NOLOGIN; a future hosted rollback still needs an approved quarantine procedure.

## Limits and next gates

This is an **inert ACL model**, not an extension/runtime/managed-platform replay. Captured non-predefined role names use explicit fictional aliases; native `pg_*` roles retain PostgreSQL semantics. Native built-in membership grantors are local bootstrap postgres rather than managed supabase_admin. The modeled login/superuser/bypass-RLS/inherit flags match the four captured role fields; this is not a complete reconstruction of every hosted role attribute. Local transition snapshots prove no local attributes/memberships changed, not that every initial hosted attribute was reproduced. Routine signatures are exact, but return types, tables and bodies are intentionally inert. No extension lifecycle hook, cron, lead-notification trigger, real request/response content or network behavior was tested.

The proposal preserves current access for all 32 roles; it is not a least-privilege cleanup of those existing roles. The tests demonstrate a carve-out for future handoff roles. No remaining production finding or Phase 2 deferral is closed.

**Next:** receive/review Supabase's supported managed-owner execution and extension lifecycle/persistence guidance, then complete the already identified post-transition broker regression/package review in a separately scoped continuation. Any hosted application still requires fresh preflight and explicit approval. Nothing in this local PASS authorizes hosted roles, grants, SQL, adapter installation or sending.

## Restrictions maintained

No hosted calls or changes; no provider connections, enrichment, customer sending, social publishing, Reddit/ad writes, real Stripe, scheduling activation, game/game-server/host operation, named prospect/task/Gmail incident modification, push, merge or deployment. No live protected-record/control hash refresh is claimed: the evidence is saved metadata plus unchanged local source, and no production operation was performed. Vercel guard/crons unchanged. All five production safety findings and seven Phase 2 deferrals remain OPEN. No Website runtime source was changed; broad Website/types/build tests were unnecessary for this test-only correction and are not claimed.

An offline evidence comparison initially stopped on this Python runtime’s unsupported `zip(strict=True)` keyword. It was rerun with an explicit equal-length assertion before `zip`; all evidence comparisons pass. No database rerun or assertion omission resulted. This portability error is recorded in INTEGRITY.json.
