# Production G1 remediation plan — review only

## Decision and boundary

The owner ACCEPTED the isolated G1 results at commit `4f9a2cd7c1646e225de3af501c5b646479570edc`: 15 fictional-database checks and 81 affected Website tests, driver lint/syntax, cleanup and source-integrity evidence. Preserve that commit and its original evidence unchanged. Acceptance applies to the local fixture, not hosted behavior or production remediation.

**Recommendation: GO for review of this narrow plan; NO-GO for production execution under the current authorization.** No production connection, fresh hosted verification, executable production migration or publication has been performed/prepared in this assignment. The local fixture-only SQL must not be installed in production.

The proposed action is to remove only the `TRUNCATE` table privilege on `public.leads` from `authenticated`. In plain English: remove the shared signed-in role's ability to empty the entire leads table, while retaining existing day-to-day permissions. The intended single privilege statement is `REVOKE TRUNCATE ON TABLE public.leads FROM authenticated;`. This line is a reviewed action specification, not a ready-to-run migration.

## What must remain unchanged

- All other direct and effective permissions, including staff SELECT/INSERT/UPDATE/DELETE, owner and service-role rights, and current REFERENCES/TRIGGER/MAINTAIN pending separate review.
- Table contents, structure, owner, RLS flags and policies, triggers, role attributes and memberships, source-reader permissions, default privileges and all other objects.
- Contact records, tasks, Ashley, Gmail history/incident/task and their workflow state. No application record reads, row counts, row hashes, enquiries or notifications.
- Deployment guard and cron configuration. Stripe simulated; enrichment, sending, scheduling activation, social publishing, Reddit, ad writes and monitoring off. No provider activity.
- Gameplay, game server and host dashboard remain excluded. No source changes or operations against them. Because the database is shared, an unverified dependency on the target grant is a stop condition, not permission to expand into those systems.

## Sequence and authorization gates

| Stage | Proposed work | Gate / outcome |
| --- | --- | --- |
| P0: owner review | Review this plan and local evidence. | Current stopping point. Local acceptance does not authorize any hosted work. |
| P1: bounded preflight | Separately authorized metadata-only review of the exact Website target and permission paths. | No writes. Return BLOCKED if baseline, executor authority or dependency safety cannot be established. |
| P2: exact package | Prepare the production-specific guarded migration, projected verification queries and reviewable diff locally, using P1 facts. Test its success and stop paths against fictional fixtures. | No hosted apply, push, merge or deployment. Report the exact package and test results for separate approval. |
| P3: explicit change approval | Owner approves the exact SQL hash, target, executor, metadata-ledger effects, bounded verification and application method. | Approval must explicitly allow this production database permission change. No implied approval from this plan or the earlier fixture test. |
| P4: one atomic application | Apply only the reviewed one-privilege change with matching preconditions and postconditions. | Commit only if all assertions pass. No automatic retries, broader revokes or application deployment. |
| P5: fresh verification | New read-only transaction checks the committed grant state and preserved metadata. | Close narrow G1 only on complete evidence; otherwise OPEN / VERIFICATION INCOMPLETE. |
| P6: review and source reconciliation | Record exact receipt, SQL hash, verification, limitations and status; propose any later source-control sync separately. | No push, merge, runtime deployment, reader activation or beta activation is authorized by this plan. |

If P1 confirms the privilege is already absent, do not restore it or apply a stale migration. Verify the current effective denial/preserved rights, document the no-op state and return for review. If only the direct grant is absent but effective privilege remains, report the remaining path and stop.

## P1: proposed bounded read-only scope

Target from the last approved metadata evidence: Supabase project `cutcpkegxwhnafrvfbcd` (shared project display name `Teamtastic Games`), with the Website-owned target restricted to `public.leads`. Reconfirm project ID and database connection identity through a secret-free receipt; do not rely on display name or local configuration alone. Historical evidence is not a fresh production baseline.

Proposed bounds: at most 10 metadata operations within 180 seconds; each SQL operation explicitly read-only, statement timeout 10 seconds, lock timeout 1 second; at most 500 retained catalog rows and 256 KiB retained projected output. Preflight counts/bounds must prevent silently truncated evidence; reaching a bound stops collection rather than renewing the budget. Retain query hashes and projected metadata/digests only, no credentials, application values or raw function/trigger bodies. Do not start P4 on an incomplete preflight.

Permitted metadata for review:

1. Exact target relation identity, schema, relkind, owner, RLS flags and relation OID within that connection; confirm it is the expected ordinary table, not a view, partitioned table, foreign table or substitute. Record any target-related inheritance/partition structure; unexpected structure stops the narrow plan.
2. Full normalized target table ACL including grantors and grant options; effective privilege matrix for authenticated, anon, service_role and owner. Record enough role/path metadata to distinguish direct, PUBLIC, inherited and ownership rights, including relevant SET/INHERIT paths and unexpected elevated role attributes. Never serialize role passwords or unrelated memberships.
3. Target policy and trigger structural/body digests where approved, role attributes/membership digests, table/schema identity and structural digest. Record the bounded catalog fields precisely in P2; do not expand to application tables or source bodies if access is unavailable.
4. Metadata establishing the intended administrative executor has authority to revoke the actual grant. Do not create roles, assume end-user identity, use a named contact session, change ownership or grant compensating rights.
5. Target-specific lock/wait counts if needed, without query text, sessions' application data or terminating sessions. Contention is a reason to postpone, not to force locks or kill other work.

Recheck source dependencies using the Website-only scope and exact source hashes. The previous 343-file lexical scan found no obvious use, but is not a full hosted/shared dependency audit or deployed source attestation. Owner/platform confirmation of legitimate maintenance dependencies on authenticated TRUNCATE is required before applying in the shared database. If that cannot be established without excluded work, mark P2 BLOCKED and return for scope review. Never infer that ordinary HTTP access itself provides arbitrary SQL execution.

## P2/P4: production package safeguards to implement only after approval

Prepare a dedicated, manually applied migration through the existing approved database migration mechanism; no general deployment command, combined release, broad migration-directory replay or copying of the fictional fixture. Review the exact migration bytes and any migration-ledger metadata write. The latter must be explicitly included in P3 approval. The deployment guard does not control direct database changes, so separate database authorization is mandatory.

The proposed transaction must:

- Use the exact target and executor established by P1, short local statement/lock deadlines (10 seconds / 1 second) and the approved bounded application window. No unbounded wait, explicit forced exclusive lock or background job.
- Revalidate normalized ACL, grant options/grantors, role/path state, owner, table identity/structure, RLS, policy/trigger metadata against the newly reviewed P1 baseline immediately before the action. Stop on unrelated drift or unknown permissions. Reconfirm effective anon TRUNCATE is false and expected non-target permissions match the baseline; do not assume the fictional fixture's other anon grants match production.
- Execute only the specified authenticated TRUNCATE revoke. No ALL, CASCADE, default-privilege change, PUBLIC/inherited-role revoke, membership/owner change or role-wide grant adjustment. If dependent grants prevent the default restricted revoke, abort and report; do not add CASCADE.
- Before COMMIT, assert direct and effective authenticated TRUNCATE are false; effective anon TRUNCATE stays false; all remaining normalized table ACL entries/grant options and effective rights, service/owner access, RLS/policy/trigger/role/structure digests match the expected one-permission delta. Unexpected inherited, PUBLIC, ownership or other authority must produce failure and rollback, not a wider fix.
- Roll back on any error, assertion failure or deadline. Keep negative receipts. No mutation retry loop. If the client times out or disconnects around COMMIT, treat outcome as UNKNOWN; use separately approved bounded read-only reconciliation before any further action.

Transaction assertions reduce drift risk but are not proof against every concurrent administrator. Use a coordinated short change window; repeat independent post-commit checks. Never introduce global role/table locks or disable other systems as a workaround.

## P5: verification and closure checklist

Proposed post-apply limit: at most 5 metadata operations within 90 seconds, same read-only SQL deadlines and output/privacy bounds. This budget is distinct from preflight and must be included explicitly in P3 approval. No destructive SQL, including a rollback-wrapped hosted TRUNCATE attempt. Do not run a live intake, task completion, provider call, payment, email or named-record test.

| Acceptance item | Evidence required | Current disposition |
| --- | --- | --- |
| Local behavior and conservative failure paths | Accepted 4f9a2cd evidence; replay affected checks if production-package guards differ. | ACCEPTED for existing fictional candidate only; production package NOT BUILT/TESTED. |
| Exact target and safe dependency scope | Fresh P1 project/connection receipt, target metadata and approved dependency confirmation. | PENDING; historical receipts only. |
| Atomic narrow change | Reviewed production SQL hash, explicit approval, apply/transaction receipt; one grant removed. | NOT AUTHORIZED / NOT RUN. |
| Effective denial | Fresh post-commit catalog read: authenticated direct/effective TRUNCATE false, anon false. | NOT RUN. |
| Preserved access/security metadata | Full before/after normalized ACL/effective rights and approved metadata digests; only intended delta. | NOT RUN in production; representative local proof accepted. |
| Source/control integrity | Guard, crons, runtime, locks and protected local sources unchanged; no unrelated deployed worker/config change initiated. | Must compare in future run; current plan changes documentation only. |
| Data/privacy boundary | Operation ledger showing no application row reads/writes, record probes or provider calls; mutation limited to grant plus approved migration receipt. | No hosted operations this planning run. This does not claim fresh row-hash proof or exclusion of concurrent third-party writes. |
| Durable record | Applied migration/source reconciliation plan and receipt; source/CI review for regrant risk without activating a monitor. | PENDING separate approval; no push/merge authorized. |

On successful independent verification, report **G1 narrow excess-grant remediation verified**, with exact time/target/SQL hash and limitations. This does not certify every SECURITY DEFINER/RPC/maintenance path, other elevated grants, full hosted staff workflow, or overall I3 readiness. If any required comparison is missing, effective privilege remains true or any preserved right changes, G1 stays OPEN and further mutation stops.

## Failure response and backout

Before COMMIT: rollback leaves the original grant state; isolated tests already demonstrate rollback. Record failure separately from application defects. After uncertain COMMIT: read-only reconciliation first, no blind replay. After a confirmed unexpected production workflow issue: preserve evidence, stop further changes and investigate within approved scope. Do not automatically regrant TRUNCATE, broaden another right, restore data, disable RLS or change service/owner permissions. A compensating grant requires a separately reviewed risk decision and explicit permission. No change here should require a data restore; a real data-loss incident would be a separate response.

## What is still open

Production G1 is OPEN until authorized application and fresh catalog verification. Its original introduction and deployed exploit path remain unverified. REFERENCES/TRIGGER/MAINTAIN and privileged-function paths need separate justification/review, not bundling. I3 identity/account/source permissions, freshness/privacy contracts and release/source evidence remain outstanding. All seven Phase 2 deferrals and five original production findings stay OPEN.

Next proposed action after owner review: separately authorize P1 metadata-only preflight and P2 local package preparation/testing, with production application still withheld. No such authorization is inferred now. Stop at this plan review.
