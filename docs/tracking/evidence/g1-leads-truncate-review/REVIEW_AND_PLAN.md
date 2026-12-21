# G1 public.leads TRUNCATE — read-only review and proposed remediation

**G1 remains OPEN. The direct and effective grant are confirmed; application exploitability is not demonstrated.** Recommend a narrowly scoped isolated-test change for review, not a production alteration. No implementation, migration or test fixture was created in this assignment.

## Plain English finding

The database gives the shared signed-in role, authenticated, permission to empty the entire leads table if a reachable SQL execution path uses that role. That is broader than ordinary day-to-day lead work. Fresh metadata confirms the privilege is effective, not just a misleading ACL listing. Anonymous users do not have this effective permission. Service-role administration retains it.

Row-level security does not protect TRUNCATE, so the existing admin-only row policies cannot be treated as protection against that operation. This is distinct from DELETE, which operates on rows under applicable policies. [PostgreSQL17 row-security documentation](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).

We did **not** run TRUNCATE, a rollback-wrapped destructive probe, a business RPC or an application endpoint. No lead records were read, counted, changed or deleted.

## What the evidence proves

Five bounded metadata operations completed in19seconds with32 catalog result rows, using read-only SQL transactions and10s statement/1s lock limits. The selected project is the existing approved shared Website project; only public.leads and related platform-role/policy metadata were inspected.

| Question | Evidence/result |
|---|---|
| Direct grant on leads to authenticated? |Yes; includes SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER/MAINTAIN |
| Effective TRUNCATE after privilege resolution? |Yes for authenticated; no for anon; yes for service_role |
| Is authenticated a directly login-capable/superuser/RLS-bypassing role? |No to all three; this does not remove privileges when a trusted gateway assumes the role |
| Can the gateway assume it? |authenticator membership has SET option for authenticated; normal platform transport, not proof of arbitrary SQL exposure |
| Is RLS enabled? |Yes. Current leads policy digests match the prior approved metadata capture |
| Does Website lead capture need this privilege? |Reviewed source uses getSupabaseAdmin and ordinary lead SELECT/INSERT; no scoped TRUNCATE requirement found |
| Found an obvious truncate/raw-SQL entry point in scoped source? |No matches in343 scanned Website API/server/function/migration files; bounded lexical scan, not exhaustive deployed-code proof |
| Is an unauthorised exploit proven? |No; no real-user session, table operation, RPC or endpoint was exercised |

[Receipts](RECEIPTS.json) and [source scan](SOURCE_SCAN.json) retain queries, metadata, exact scan patterns, source file hashes and limitations.

## Reachability assessment

The grant is a real database capability, but an HTTP request is not automatically an arbitrary SQL session. The documented PostgREST table interface exposes row-oriented HTTP operations; exposed functions are a separate RPC surface that may perform other operations depending on function code and permissions. Neither fact establishes an actual TRUNCATE path in this deployment. [PostgREST table interface](https://docs.postgrest.org/en/stable/references/api/tables_views.html), [function/RPC interface](https://docs.postgrest.org/en/stable/references/api/functions.html).

The source review found no direct leads TRUNCATE command, obvious named generic SQL executor or request.sql-style entry point in the stated343-file scope. Protected Website intake delegates to the server-side lead handler, which uses server credentials. Existing Office source similarly uses server-side database access. No source requirement for client-role TRUNCATE was identified.

This is **not** a declaration of non-exploitability. The scan is lexical; dynamic/wrapped SQL or differently named functions may escape those patterns. Current deployed payload identity was not established by the previous deployment metadata receipt. All callable hosted functions, trigger behavior, application clients and unrelated/shared code were not audited; no raw hosted bodies or unapproved catalogs were fetched. Game/server/host code remains excluded. A privileged SECURITY DEFINER operation could also have a different authority path; removing this one role privilege is not a blanket RPC security fix.

Severity is therefore **potentially high impact if reachable**, with reachability and likelihood unverified. No data loss, exposed attack endpoint or current unauthorised access is claimed. The confirmed unnecessary permission can still be reduced without first attempting a destructive exploit.

## Source and origin assessment

The Website source migration202607030001_reliable_lead_capture grants authenticated only SELECT, INSERT, UPDATE and DELETE on public.leads. Its grant is additive; it does not strip other existing rights. The November29 direct-public-intake fix targets anon insertion and explicitly preserves authenticated staff/service access. Later staff-policy source moves row eligibility behind the backoffice-role helper; those row policies do not govern TRUNCATE.

The inspected source does not identify when or by whom TRUNCATE was originally added. A previous/default/manual grant is a possibility, not a verified origin. Do not attribute it to a specific migration or platform default without evidence. Source comments saying preserve staff access are not approval of whole-table maintenance rights.

## Recommended minimal remediation — proposed only

**Remove only TRUNCATE on public.leads from authenticated.** Preserve ordinary staff SELECT/INSERT/UPDATE/DELETE, all current service-role and owner permissions, RLS/policies, triggers, ownership, role memberships, other tables, guard and crons. Do not revoke ALL, modify shared role inheritance, add CASCADE, change defaults globally, or widen another grant to compensate.

REFERENCES, TRIGGER and MAINTAIN are also outside the CRUD list in the reviewed source and merit a separate justification review. They are not silently bundled into the initial fix. [PostgreSQL privilege descriptions](https://www.postgresql.org/docs/17/ddl-priv.html).

The future candidate must check fresh direct/effective permission paths. If PUBLIC, an inherited role, ownership or another path keeps effective authenticated TRUNCATE true after the narrow revoke, stop and report the specific path. Do not alter an unrelated/shared role, owner or game/host permission without expanded explicit scope. Removing this one direct grant does not automatically resolve separate privileged-function exposure.

No production SQL/migration or executable patch is prepared or applied here. This is the action specification for a separately approved local implementation/test stage.

## Proposed isolated acceptance tests — NOT RUN

Use an owned, disposable PostgreSQL17 database and labelled fictional leads only. No production clone, real customer data, provider functions, vault, cron, notifications or network-capable insert triggers. A representative fixture proves PostgreSQL privilege behavior; it must not be presented as an exact replica of unreviewed hosted policy/function semantics.

1. **Establish a valid baseline.** Reproduce the relevant direct role grant, non-login/role-switch behavior, service-role access and representative admin/non-admin RLS. Record role/table/policy/ACL metadata and exact fictional row fingerprints.
2. **Demonstrate the problem safely.** In an explicit disposable-fixture transaction/savepoint only, prove that authenticated can truncate fictional rows even under a restrictive row policy; roll that fixture change back. Never perform this on hosted public.leads, even inside a transaction.
3. **Apply the one-privilege candidate locally.** Assert direct/effective authenticated TRUNCATE becomes false, anon stays false and service-role permissions are unchanged. No other privilege, role membership, table owner, policy or trigger changes.
4. **Prove denial and preservation.** A separate non-superuser fixture actor assuming authenticated attempts TRUNCATE and must receive the expected permission denial. Verify every fictional row remains unchanged. Do not accept a denial caused only by read-only transaction mode, foreign-key restrictions or a test harness error.
5. **Prove permitted operations remain permitted.** Authorized fixture staff retain intended CRUD under representative RLS; ordinary/non-admin/anonymous fixtures retain their intended denials. Server-side/service-role capture continues to insert/read fictional leads without TRUNCATE and without real notification delivery.
6. **Cover other privilege paths.** Fictional PUBLIC/inherited-role cases demonstrate that removing the direct grant alone cannot claim closure if effective privilege persists. Detect that outcome; do not silently revoke other paths.
7. **Verify scope and repeatability.** Fresh-candidate preconditions detect ACL/policy/owner drift; the candidate has only the intended privilege delta. Exercise transaction failure/backout in the isolated database, preserve failures, and prove owned cleanup. No CASCADE or default-privilege rewrite.
8. **Run appropriate regressions.** Affected database/security, lead-capture and Office/staff-access tests plus required repository checks for the exact future file set. Do not run a live inquiry, email, payment, provider or gameplay test. No test/assertion weakening; heavy stages sequential with resources recorded.

These are planned tests, not passing evidence. No Docker fixture or implementation was started in this read-only assignment.

## Future change/publication boundary and closure

If separately authorized, the proposed change set should contain one narrowly scoped privilege migration, meaningful isolated SQL regression coverage and evidence/status documentation. No Website runtime, gameplay/game-server/host, sender, scheduler or existing task changes are expected. Discovery of a required wider change must return for review.

After local tests pass, report the exact candidate diff, before/after privilege matrix, protected-state/cleanup evidence and risks **before** asking for production publication permission. Do not push, merge, apply a hosted migration or deploy without the required separate authorization. The deployment guard stays in place; a database privilege change is not permission to deploy all of main.

If a hosted change is later approved, verification should remain catalog-only: effective authenticated TRUNCATE false, anon false, expected service/owner/CRUD rights unchanged, policy/owner/membership hashes stable. No real destructive probe, lead submission, row reads or notification required. Record the grant snapshot and authorised change receipt.

G1 closure requires the intended effective denial and preserved permitted behavior backed by isolated tests and an authorised hosted catalog receipt. No claim that every RPC/privileged maintenance path is safe follows from that closure. If existing shared-code dependencies cannot be justified within the Website scope, leave the change BLOCKED rather than touch game/host code.

### Backout and durability

A privilege change should not alter data. Test rollback only on the disposable fixture. Do not automatically re-grant the confirmed risky permission in production as a generic rollback. On unexpected workflow failure, pause further changes, preserve evidence and investigate the specific dependency; restoring TRUNCATE requires a separate risk decision and explicit approval. Never restore data or broaden permissions blindly.

Future regression/CI should detect reintroduction of this excess grant on the target table. Do not activate a monitoring schedule or automated alert as part of this plan. Review future grant/bootstrap changes for re-grant risk; an untracked origin cannot be treated as resolved merely by guessing it.

## Status and stopping point

**Read-only review completed with explicit reachability limits. Plan ready for review. G1 remains OPEN; implementation and production changes remain NO-GO.** The next proposed authorization is the isolated one-privilege candidate and tests only, followed by human review—not production application.

All seven Phase2 deferrals and original five production findings remain OPEN. Tasks stay open; Ashley and Gmail not accessed or changed. Guard/crons intact. Stripe simulated; enrichment, outbound, social, Reddit and ad writes/monitor off. Gameplay/server/host excluded. No implementation, push, merge, deployment, activation or production privilege change.
