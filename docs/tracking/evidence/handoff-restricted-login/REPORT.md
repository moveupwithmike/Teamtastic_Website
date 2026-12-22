# Restricted-login local implementation — BLOCKED acceptance checkpoint

**Implemented locally; verification is incomplete. No local acceptance PASS and no hosted-ready claim.** The recurring five-second driver connection-queue timeout stopped the final replay before permission installation. Database reruns stopped; failures and all cleanup evidence are preserved. No hosted access, push, merge, deployment or activation.

## Plain English

The new connection account can ask whether one exact approved handoff is still allowed, while direct customer-table reads and writes are denied. An internal role that cannot sign in owns two narrow checking functions. The existing handoff functions remain SECURITY INVOKER and unchanged. No broad service-role/installer fallback exists in the new adapter.

The last substantial run passed 44 checks, including a successful fake delivery, real lock races, direct-access denials, role-escalation denials, identity/capability checks and transaction-reuse holds. That run then failed while preparing an intentionally wrong-principal test: the installer correctly lacked permission to grant access to a function it no longer owned. The harness now uses only its owned fictional administrator for that intentional test grant and revokes it afterward. That correction and the remaining checks have **not** completed verification: the next run failed on its first ordinary database connection, before any new permission code was installed.

Docker itself responded to the final probe in 0.109 seconds. Memory was 33% free, with about 12.8 GiB swap used and 28 GiB available disk. Resource pressure exists, but neither that nor a daemon outage is proven to be the timeout cause. The original pre-scenario subprocess incident and the recurring queue-timeout incident remain OPEN. This evidence does not close any of the five production findings or seven Phase 2 deferrals.

## Exact implementation boundaries

All executable additions are in **devtools/handoff-restricted-login**, outside workers and automatic migrations:

- **permissions.sql:** atomic, fixture-identity-bound role/grant/RLS/function package. No hosted credentials or general installation endpoint. The restricted login has an ephemeral test password set only in memory by the harness.
- **adapter.mjs:** reserved-connection adapter using the exact dedicated login, two private functions, existing lock/transaction deadlines and connection-loss/no-resend semantics. No SET ROLE or privileged fallback.
- **verify.mjs:** derives the preserved real-driver scenarios and adds positive/negative permission, provenance, scope, search-path, RLS, original-integrity and transaction-binding tests. New assertions do not weaken earlier ones. Fetch/provider activity is disabled; transport is fake.
- **README.md:** execution instructions, exact scope and operational limitations.

The necessary private bookkeeping addition is **eddy_handoff_private.transaction_bindings**: attempt ID, backend ID and full PostgreSQL xid8 transaction ID only. A successful authorization inserts it in the same transaction. It stores no recipient, body, token, approval or provider credential. The login has no direct access; the executor can SELECT/INSERT under matching session/backend/transaction RLS, with no UPDATE/DELETE. A copied token and manually acquired advisory lock cannot recreate an authorization in a later transaction. This is additional private proof state, not a change to original communication history or the accepted handoff table/function definitions. Hosted retention/cleanup has not been designed or approved.

## Permission inventory for review

| Principal | Exact local additions |
|---|---|
| eddy_handoff_login | LOGIN, NOINHERIT, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS. Private-schema USAGE; EXECUTE only on the two new application brokers. No protected-table grants, claim creation, settlement, approval, history editing or sending authority. |
| eddy_handoff_executor | NOLOGIN and the same non-administrative attributes. Owns exactly the two new broker functions; no protected-table ownership. Private/public schema USAGE. No schema CREATE after installation. |
| Executor internal reads | Full SELECT required by unchanged rowtype/SELECT-* logic on attempts, drafts, prospects, config and claims. Column-exact SELECT on leads, bookings, deals, tasks, clients, classification records, suppression, messages and enrollments; SELECT on two unchanged invoker classification views. Exact columns appear in permissions.sql and column_grants in the partial replay. |
| Executor existing writes | UPDATE(state) on claims with claimed → in_flight RLS; UPDATE(last_error) on uncertain/prepared attempts with exact in-flight marker. No existing INSERT/DELETE, status, approval, message, token or receipt edits. |
| Executor function access | EXECUTE added only on the unchanged public.lock_marketing_email_handoff and public.marketing_handoff_stop_reason. Existing server/browser grants remain intact. |
| Executor policies | Fourteen dedicated SELECT policies plus two narrow UPDATE policies on existing tables. Existing policies remain unchanged. These internal reads span the established single Website pipeline, not a claimed new tenant boundary. |
| New broker exposure | Private schema, fixed pg_catalog/pg_temp search path, fully qualified table/function references, no dynamic SQL, no defaults/overloads, default PUBLIC EXECUTE revoked atomically. Session-user and exact installed database checks; no caller JWT/GUC authority. |
| Installation-only authority | Temporary SET permission for the installer on the new executor and temporary CREATE on the new private schema permit ownership transfer, then are revoked. Final stronger grantor/SET/INHERIT audit is implemented but awaits replay. No such authority goes to the login. |

The executor's internal reads are **broader than ideal** because the unchanged accepted functions and views require them. They are not described as a universally minimal hosted design. Future schema/function drift must trigger review. No original source/classification semantics were rewritten to reduce these dependencies.

PostgreSQL's existing catalog/builtin access, UUID helpers and PUBLIC TEMP/CONNECT defaults remain. This is not a SQL firewall. No global PUBLIC permissions were revoked. Shared-system effective grants, session pooling, TLS, connection allocation/resource enforcement and non-exposure through hosted Data API still need separate verification/approval. The captured schema cannot prove a new multi-account boundary; the scope remains the existing single Website pipeline.

Privilege-transfer and definer safeguards were checked against [PostgreSQL 17 GRANT guidance](https://www.postgresql.org/docs/17/sql-grant.html) and [SECURITY DEFINER guidance](https://www.postgresql.org/docs/17/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY). Those sources guide implementation; they do not substitute for the blocked tests.

## Verification ledger — no passing full run

| Evidence | Result | Meaning |
|---|---|---|
| initial.json | 2 PASS, 1 FAIL | Atomic install denied ownership transfer without SET permission. No broad fallback; cleanup true. |
| owner-transfer.json | 2 PASS, 1 FAIL | Attempt to regrant ADMIN to own grantor rejected. Corrected to temporary SET only. |
| set-option.json | 32 PASS, 1 FAIL | Functional path passed; integrity check found the inherited negative-control test's extra view grant. Test now restores that grant. |
| security-replay.json | 44 PASS, 1 FAIL | Permission/race checks passed, then intentionally wrong-principal fixture grant denied to non-owner installer. Harness corrected to owned-fixture admin, verification pending. |
| final-node.json | 0 PASS, 1 FAIL | QUEUE_TIMEOUT at first admin connection, before permission install. Infrastructure/driver incident, not evidence of a broker denial. Database verification stopped. |
| restricted-login-lint.stage.json | PASS, 6.254 s | Scoped ESLint on current source. |
| restricted-login-types.stage.json | PASS, 4.957 s | Affected Deno source check, frozen dependency lock, imports denied. Not a Deno runtime replay or full Website strict-types claim. |
| CLEANUP_AND_HEALTH.json | PASS | All five owned roots independently absent; automatic cleanup true for every run. |

Stages ran individually. The 44-pass partial replay took 106.006 seconds (~99.6 MB peak child RSS); the interrupted final replay took 41.954 seconds (~97.1 MB). All original failures remain in their separate output files; evidence paths were not overwritten. No timeouts were increased, assertion skipped, Docker engine restarted or shared database reset.

Current SQL, adapter, accepted helpers, fixture and dependency hashes **match the 44-pass partial run**. The verifier subsequently changed for the fixture-admin grant and stronger ACL/membership/cross-connection assertions. Those stronger checks remain unverified. Earlier passes are therefore retained as scoped partial evidence, not promoted into a complete final acceptance. INTEGRITY.json records the comparison.

The requirement ledger in REQUIREMENTS.json separates observed passes, incomplete verification and future hosted scope. In particular these still need completion: exact strengthened function-ACL/membership checks; wrong-session/JWT denial after intentional fixture grant; temp-object/search-path attacks; explicit executor RLS-denial/no-fallback case; private broker anon/authenticated denials; final restored catalog/control check; complete current Node and Deno runtime replays. No full Website build/regression was repeated because runtime/Website/package/migration source is unchanged; earlier accepted evidence remains historical, not fresh certification of this new package.

## Next concrete step

Resume with a **bounded local connection-lifecycle diagnostic**, before another full database replay. Capture timestamps and safe failure details for ownership verification, custom Docker socket opening, PostgreSQL authentication and pool lease acquisition. The last failure had no held lease or handoff transaction: it occurred on the first admin query. Do not infer pool exhaustion, relax five-second limits, skip ownership checks or blame Docker without evidence. Preserve the failed run and stop again if instability recurs.

Once infrastructure is understood and stable, replay the remaining security checks and complete Node/Deno runs sequentially. Only a complete accepted local result can justify proposing a separate hosted package. Do not infer approval to install roles/SQL, connect providers, deploy a worker or enable the 50-prospect beta.

## Integrity, records and restrictions

INTEGRITY.json confirms runtime email/delivery/coordinator/approved-outreach source, original adapter/verifier/driver/helper/schema, SQL review artifact, Website package files and guard/crons are unchanged from 7147b92. Earlier prototype/setup evidence is byte-identical. Only this new devtools/evidence package and status records change. No protected named record, task, Gmail incident or production control was accessed or modified; no fresh hosted hash comparison is claimed.

Enrichment, sending, social publishing, Reddit/ad writes and scheduling remain OFF; Stripe simulated. Gameplay, game server and host dashboard remain excluded. No hosted change, push, merge, deployment or activation. **Recommendation: BLOCKED for local acceptance and NO-GO for hosted changes.** Preserve this local recovery checkpoint for human review.
