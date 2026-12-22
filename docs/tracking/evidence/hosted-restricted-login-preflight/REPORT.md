# Hosted read-only preflight and local review package

**Read-only metadata preflight completed within its bounded scope. Hosted readiness is BLOCKED.** A concrete inherited-permission problem prevents the new account from being described as restricted to its two handoff operations. The exact dormant SQL proposal and preserve-state quarantine draft are prepared locally for review, but neither is apply-ready or complete-package acceptance-tested. No hosted changes, credential retrieval, worker invocation, push, merge or deployment.

## Findings in plain English

The project and core Website objects match the earlier inspection. The important sending/enrichment/social/ad flags remain off. The new handoff roles/tables/functions are still absent. However, the real database gives every database role access to its networking extension. A new handoff login would inherit that access even though its explicit grants contain only the two intended checking functions.

That includes access to networking functions, the request queue, responses and its sequence. This violates the approved requirement that the new login cannot initiate provider/outbound activity or read unrelated request information. It was established from ACL metadata only: **no HTTP function was called and no queue/response contents were retrieved**. It is a database-role capability finding, not a tested anonymous web exploit. No new handoff login currently exists.

NOINHERIT does not remove PUBLIC rights, and a REVOKE on only the new role does not override PUBLIC. PostgreSQL combines applicable grants; it has no per-role negative grant to subtract these shared rights. [PostgreSQL GRANT semantics](https://www.postgresql.org/docs/17/sql-grant.html). The extension's networking role is described in [Supabase pg_net guidance](https://supabase.com/docs/guides/database/extensions/pg_net). No network request was needed to establish the privilege mismatch.

## Fresh hosted observations

Project cutcpkegxwhnafrvfbcd is ACTIVE_HEALTHY, Teamtastic Games, us-west-2, PostgreSQL server 170006 / managed release 17.6.1.063. This is the established shared Website backend; no game object or data was changed or exercised.

| Scope | Result | Limit |
|---|---|---|
| Identity | Database postgres; installer/session postgres, CREATEROLE, not superuser, BYPASSRLS; cluster_name main | postgres/main are common names, not a unique project binding. Actual TLS/endpoint routing remains untested. Management project metadata gives db.cutcpkegxwhnafrvfbcd.supabase.co, with no credential. |
| Proposed objects | Two roles/private schema/claim table and four base functions absent; proposed triggers absent | No installation occurred. |
| Controls | Outbound off; prospecting, nurture, sequence follow-ups, manual Apollo/phase3 enrichment, social, LinkedIn, Reddit approval, Google/Meta writes and ad monitor false | Master true / auto-paused false / phase4_email false. No flag changed. No actual provider-delivery claim is inferred from flags alone. |
| Function baseline | All seven previously captured core function hashes unchanged; ten relevant functions inspected | Exact source/ACL/owner metadata, no function execution. |
| Relevant schema | Fifteen table/view objects, seven relevant triggers and seven existing policies captured | This is not a full shared-application/game audit. |
| Customer-table access | No PUBLIC table grants on the 13 scoped existing Website tables; classification views remain security_invoker | Existing authenticated/service permissions preserved, including G1 TRUNCATE removal from authenticated leads. |
| PUBLIC networking | net schema grants PUBLIC USAGE; three HTTP functions grant PUBLIC EXECUTE; request queue/response tables grant PUBLIC SELECT/INSERT/UPDATE/DELETE/TRUNCATE; queue sequence grants PUBLIC rights; no RLS on those two network tables | New direct database login would inherit these rights. No queues, payloads, headers or responses read. This is the installation gate. |
| Other PUBLIC relation metadata | Fifteen privilege entries across six extension objects; cron/extension schemas are not generally PUBLIC-USAGE reachable, unlike net | Not fifteen customer tables. No broad revocation performed. |
| Definer surface | Zero functions reachable through both PUBLIC schema USAGE and PUBLIC definer EXECUTE in the aggregate check | Distinct from explicit anon/authenticated grants reported by advisors; no blanket security certification. |
| Connections | 23 current DB sessions, no idle-in-transaction or lock waits, max_connections 90 at initial snapshot | Snapshot only, not an approved global pool allocation. |
| Exposure settings | pgrst.db_schemas null in this SQL session | Dashboard/Data API exposed-schema configuration remains unconfirmed. Do not assume private schema exposure is verified. |

Existing job metadata shows send-approved-outreach, draft-sequence-followups and website-advertising-safety inactive. phase3-apollo-enrichment and quiz-abandoner-nurture jobs are already active, while their observed feature gates are false. Their state did not change. No job was run, enabled, disabled or edited, and no command text or job credentials were retrieved. Do not turn this snapshot into a claim that every existing job has completed a fresh no-send execution test.

## Deployed source matters

The actual send-approved-outreach deployment is ACTIVE version 34. It has no dedicated handoff factory wired in, and recovery runs before its off checks. It was retrieved as source only and never invoked. Recovery can finalize accepted attempts, so that worker cannot be used as a read-only/no-write probe under current restrictions.

WORKER_SOURCE_DIFF.json compares the seven retrieved files to local source. Four differ: handler.ts, _shared/runtime.ts, _shared/marketing-delivery.ts and _shared/email.ts. index.ts, outreach.ts and deno.json match. A future deployment cannot be treated as merely adding a connection string; its exact helper/promotion surface must be reconciled and reviewed, including the new handoff module. No helper or worker was modified in this task, and no full current-main deployment is proposed.

## Before/after integrity and query limits

The bounded catalog/control capture at 03:11:11 UTC matches the repeat at 03:17:10 UTC for controls, additional flags, tables/ACLs, functions, triggers, policies, views, PUBLIC privilege count and inspected job states. Final check at 03:17:36 UTC still finds zero new handoff roles/schema/table/functions and the same three PUBLIC networking functions. BEFORE_AFTER.json records comparison scope.

The new 13-field control projection hashes to 34dc83b899e224cccc2faaf8304bf9e9 before and after. Its values match the prior saved 13 flags. The earlier 9822... receipt used a different projection, so the hash strings themselves are not compared as if their algorithms/scopes were equal.

Only catalog/role/grant/policy/source metadata, explicit non-secret control flags and aggregate session counts were inspected. No pg_authid/password, complete system_config, business row contents, named prospect/task, Gmail incident, provider key, magic link, pending-receipt ID or network queue data was read. No fresh named-record hash sweep is claimed.

One initial read-only catalog query had a parenthesis syntax error; corrected SQL and original failed query/error are retained. The result parser initially selected the explanatory untrusted-data boundary text rather than the JSON array; it was corrected against the already-saved response, without repeating a mutation or following any returned instructions. These were inspection/harness errors, not product failures or hidden passing tests.

## Local review package — exact proposal, not ready to apply

The files under devtools/hosted-restricted-login-review include:

1. **blocked-install.sql.review**: atomic outer transaction, bounded DDL timeouts, the exact reviewed base coordination and broker object/permission body, actual installer/database literals, dormant NOLOGIN CONNECTION LIMIT 1, current ten function/control assertions. It first refuses the inherited PUBLIC network condition and also retains an immutable review hold for unresolved dependencies/identity/TLS/replay. No password, LOGIN-enabling command or automatic permission workaround. Do not remove its guards to deploy.
2. **public-network-guard.sql**: metadata-only assertion used by that candidate. No queue rows or network function execution.
3. **quarantine.sql.review**: future preserve-state disable/revoke proposal for only new principals/functions. No DROP/CASCADE, shared restore, record deletion, token expiry or uncertainty clearance; no global backend kill. Not rehearsed or approved for execution. No rollback was needed hosted because nothing was applied.
4. **build-review-package.py**: deterministic offline generator and source-hash manifest. Reproducibility and Python syntax pass.
5. **preflight SQL and verify-network-guard.mjs**: exact bounded metadata capture and isolated stand-in permission test.

The proposed SQL body remains the two roles, private schema, two tables, six functions, two shared-table triggers and 19 policies from the approved review plan. No shared PUBLIC/pg_net permission alteration is added. No executable automatic migration was created. The current blocked candidate is not a substitute for the still-required complete role/installer/TLS/schema/rollback replay. Runtime adapter coding and off-gate refactor were deliberately not advanced past this new permission-design blocker.

## Local validation performed

The isolated fixture contains inert stand-ins, not the real pg_net extension. Four assertions PASS:

- A fictional NOINHERIT role still inherits PUBLIC schema, queue-table and function permissions.
- The exact safety guard rejects that condition before the handoff role is created; SQLSTATE 42501 observed.
- A stand-in namespace with PUBLIC reachability removed passes that guard.
- No HTTP function/request row is used and the empty fixture queue remains empty.

The one private fixture was removed; independent directory absence verified. Scoped ESLint passes. Package generation is deterministic and Python syntax valid. No complete candidate install/quarantine or hosted TLS replay was run. The earlier 50/50 local proof remains historical PASS for its narrower captured environment and unchanged source; it does not supersede this fresh hosted permission gap. Detailed results: public-guard-test.json, LOCAL_PACKAGE_CHECKS.json, CLEANUP.json and the stage receipts.

## Remaining gates and recommendation

**NO-GO for hosted role/SQL installation, credential enablement or deployment.** Before continuing implementation, review a separately scoped read-only pg_net dependency/privilege assessment and remediation design. A targeted, owner-approved replacement of PUBLIC access would have to preserve all legitimate managed/system/webhook/cron/shared-application roles and survive extension updates; it cannot be inferred safe from this metadata. Do not revoke global PUBLIC rights, disable the extension, add RLS to managed tables or change game/server/host writers as part of this package.

If preserving those shared dependencies is incompatible with the restricted-login contract, return an alternative isolated execution/transport design for explicit approval and equivalent connection/transaction/no-resend proof. No postgres/service-role credential fallback or generic SQL proxy is accepted as a shortcut.

Also still open: actual project-unique TLS/session binding (postgres/main alone is insufficient), Data API exposure confirmation, external shared-writer ownership, private proof retention, global capacity and exact worker/helper promotion/disabled-state testing. All five existing production findings and seven Phase 2 deferrals remain OPEN; the inherited-network finding is an additional hosted design blocker, not a closed prior finding.

The guard and all restrictions remain: enrichment/sending/social/Reddit/ad writes/scheduling activation off, Stripe simulated, named records/tasks/Gmail unchanged, gameplay/game server/host excluded. No hosted mutation, outbound delivery/enrichment request, push, merge, deployment or secret creation.

## Advisor snapshot — no broad remediation

The platform reports complete security/performance/health check coverage for this request. Warnings include [anonymous definer execution](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) (39), [authenticated definer execution](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) (440), [RLS initplan](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan) (19), [multiple permissive policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies) (165), [extension in public](https://supabase.com/docs/guides/database/database-linter?lint=0014_extension_in_public) (1), and [unsupported reg types](https://supabase.com/docs/guides/database/database-linter?lint=unsupported_reg_types) (13). The anonymous-sign-in policy check lists 122 affected objects but supplies a malformed remediation field, recorded as unavailable rather than inventing a link. Many objects are outside Website scope. These are advisory metadata, not demonstrated vulnerabilities, and none was altered or exercised. Do not treat this snapshot as closure of the existing Gmail incident.
