# Hosted restricted-login plan — owner review only

**Recommendation: GO for review and a separately scoped read-only preflight; NO-GO for hosted installation, credential setup, deployment or activation today.** This turn creates documentation only. No hosted database was queried, no credential was retrieved, no application/SQL implementation was changed and no provider was activated.

Plain English: create a separate database connection account that can ask two tightly controlled questions about one exact approved handoff. It cannot browse contacts, approve messages, create sending claims or record a delivery. Prove this on the actual hosting setup while all sending controls stay off, before considering a worker deployment. The local proof is complete; the hosted connection and installation are not yet proven.

## 1. Starting point and evidence limits

Local baseline **a85707b** passes 50 restricted-login checks under Node and the same 50 under Deno, plus 32 original prototype regressions, affected source checks and cleanup. See [completed local report](../handoff-connection-recovery/REPORT.md).

The last saved hosted metadata snapshot, December 22 UTC, identifies Website backend **cutcpkegxwhnafrvfbcd**, within the shared Teamtastic Games project, PostgreSQL 17.6. It recorded the base handoff table/functions as absent and controls off. That is historical evidence, **not a fresh hosted baseline**. The shared project label does not authorize any gameplay/game-server/host changes. If project identity, object presence, dependencies, policies or hashes differ, stop and reconcile before proposing an apply package.

The current source worker has no hosted handoff factory wired in. A separate issue matters for safe verification: handleOutreachRequest calls recoverMarketingHistory before reading the off switches; that recovery can call finalize_marketing_email_attempt on accepted attempts. Therefore, **do not invoke the current live worker as a read-only or zero-write probe**. This source observation is not proof of the current deployed worker's bytes. Preserve the existing Gmail incident/tasks and all named records.

## 2. Exactly what a future hosted package would add

[PROPOSED_INVENTORY.json](PROPOSED_INVENTORY.json) records every source hash, object, policy, trigger and GRANT from the tested review artifacts. It is an inventory, not executable hosted SQL. The original SQL remains outside automatic migrations.

### Package A — required base handoff coordination, if still absent

Source: devtools/stop-before-send/review-artifact/prepare_marketing_email_handoff.sql.

| Object | Proposed change |
|---|---|
| public.marketing_email_handoff_claims | New table: attempt_id FK/primary key, one-use token, claimed/in_flight state and creation time. Enable RLS; revoke PUBLIC/anon/authenticated rights; existing service_role gets SELECT/INSERT/UPDATE with handoff_backend_only policy. No backfill. |
| public.marketing_handoff_stop_reason(uuid,jsonb) | New SECURITY INVOKER check of exact attempt/message, controls, identity/approval, classification, suppression, replies and sequence state. Empty search path. |
| public.prepare_marketing_email_handoff(uuid,jsonb) | New SECURITY INVOKER preparation function. Creates the claim and sets the existing attempt to uncertain with a no-retry marker. Server only. |
| public.lock_marketing_email_handoff(uuid,uuid,jsonb) | New SECURITY INVOKER lock/recheck function, retained inside one transaction across transport. Updates claim state and attempt last_error only. |
| automation.lock_marketing_stop_writer() | New SECURITY INVOKER trigger function participating in recipient lock ordering. |
| messages_marketing_handoff_stop | New BEFORE INSERT / UPDATE OF direction,prospect_id,from_address trigger on public.messages. Existing AFTER inbound handling and other triggers stay intact. |
| suppression_marketing_handoff_stop | New BEFORE INSERT / UPDATE OF email trigger on public.suppression_list. Existing suppression semantics remain intact. |

The four functions receive server-only EXECUTE in the base artifact, with PUBLIC/anon/authenticated explicitly revoked. Package B adds executor access to exactly the lock and stop-reason functions, not preparation or stop-writer execution as an API.

**Shared-system gate:** the two triggers affect supported inbound/suppression writes even when marketing is off. Before applying them, identify actual writer roles/owners, their invoker/RLS permissions, relevant recursion/lock order and latency tolerances. A writer lacking the required prospect lookup must not be fixed by broad grants or a new definer fallback. If another shared application cannot be shown compatible without changing excluded components, stop. No game/host execution or real Gmail reply insertion is proposed as verification.

### Package B — restricted login and two private broker operations

Source: devtools/handoff-restricted-login/permissions.sql, with the hosted adaptations below still to be prepared and tested.

| Object | Proposed change |
|---|---|
| eddy_handoff_login | Dedicated NOINHERIT, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS principal. Recommend creating it **NOLOGIN initially**; a later bounded connection probe separately enables LOGIN and its new credential. No membership in service_role, postgres, the executor or another privileged role. |
| eddy_handoff_executor | NOLOGIN with the same non-administrative attributes; owns only the two broker functions. Not a protected-table owner. No lasting schema CREATE permission. |
| eddy_handoff_private | New private schema, absent from exposed Data API schemas. No PUBLIC/anon/authenticated access. Schema USAGE only to login and executor. No public REST aliases. |
| eddy_handoff_private.transaction_bindings | New RLS-protected table with attempt_id UUID primary key, backend_id integer and transaction_id xid8. No message, recipient, token, approval or credential content. Owned by the trusted installer, not the executor. Executor SELECT/INSERT only, with binding_read/binding_insert policies requiring the dedicated session and current backend/transaction. Login has no table rights. |
| eddy_handoff_private.authorize(uuid,uuid,jsonb) | New SECURITY DEFINER function owned by the non-login executor. Verify actual session_user and installed database, exact one-use capability, then call unchanged invoker lock/check logic. Insert private transaction proof only on success. Return minimal decision/PID/transaction information. |
| eddy_handoff_private.verify_transaction(uuid,uuid,integer,xid8) | New SECURITY DEFINER function verifying the exact caller, same backend/full transaction, recipient lock and in-flight claim/proof. A copied token or manually acquired lock cannot recreate authorization after commit. |

Both brokers: fixed pg_catalog,pg_temp search path, fully qualified objects, no dynamic SQL, no default arguments/extra overloads; create/restrict/transfer ownership atomically so default PUBLIC EXECUTE is never exposed. Login receives EXECUTE only on those two new application entry points. Approved database session identity remains authoritative; user/JWT/GUC claims cannot substitute for it.

### Exact executor privileges and policy additions

These are internal executor rights, **not direct login access**. They are broader than ideal because unchanged rowtype SELECT-* and classification views require them. They must be reviewed against fresh hosted definitions and future schema drift.

| Object | Executor privilege |
|---|---|
| marketing_email_attempts, outreach_drafts, prospects, system_config, marketing_email_handoff_claims | SELECT on all columns. UPDATE(last_error) on attempts; UPDATE(state) on claims only. No other existing writes. |
| leads | SELECT(id,context,prospect_id) |
| bookings | SELECT(id,context,prospect_id,lead_id,source,confirmed_at,google_event_id) |
| deals | SELECT(id,prospect_id,stage_source,stage_source_id) |
| tasks | SELECT(id,prospect_id) |
| clients | SELECT(id,primary_prospect_id) |
| production_record_classifications | SELECT(id,record_type,record_id,classification,reason,actor,evidence,created_at) |
| latest_production_record_classifications, production_record_classification_status | SELECT on the two unchanged SECURITY INVOKER views |
| suppression_list | SELECT(email_normalized) |
| messages | SELECT(prospect_id,direction) |
| sequence_enrollments | SELECT(id,prospect_id,status,current_step,next_action_at) |
| New public lock/stop-reason functions | EXECUTE only on those two exact signatures |

Add handoff_executor_read SELECT USING(true) policies for this **non-login executor only** on the 14 tables above (13 currently existing tables plus the new claim table). These policies permit the executor's required internal reads across the established single Website pipeline; they are not per-contact tenant policies. The login cannot assume that role or query those tables.

Add two executor UPDATE policies: claimed → in_flight on claims, and exact uncertain/prepared → uncertain/in-flight last_error marker on attempts. Existing policies are not replaced or loosened for any existing principal. Including the base service policy and the two private binding policies, the full package adds **19 policies**, two roles, one schema, two tables, six functions and two shared-table triggers.

Do not alter any existing lead/profile/approval/receipt/history function body, classification view, admin access, public intake restriction or gameplay object. No original data backfill, reclassification, approval reuse, thread reassignment or recovery-hold clearance.

## 3. Hosted adaptations that are NOT yet implemented or accepted

The fixture SQL cannot be pasted into production. Before an exact apply/rollback package is reviewed:

1. Replace the __OWNED_DATABASE__ and private fixture cluster checks with exact, freshly verified hosted project/endpoint/database/session binding. Do not simply delete safety assertions. A common database name alone does not identify a Supabase project. Bind a project-specific, TLS-verified direct endpoint (or explicitly verified pooler route) and dedicated credential to the actual session identity; include the observed non-user-settable cluster identity only if preflight proves it meaningful and stable. If this binding cannot be established without trusting caller-controlled settings, return NO-GO instead of copying the fixture cluster check.
2. Replace eddy_p2a_installer with the actual trusted installer principal. Prove ownership-transfer capability and remove temporary SET/CREATE rights in the same transaction. Record automatic ADMIN memberships explicitly; no new privileges to the connection login or existing admins.
3. Replay the proposed NOLOGIN-first installation and later LOGIN step locally. Recommend a **one-connection limit for the initial diagnostic only**, with one probe at a time. Test expected refusal of a second session separately; do not pretend this already matches the unrestricted local two-connection isolation tests. A production worker/global capacity allocation needs another measured decision.
4. Implement and test actual TLS transport; the current owned Docker pipe and ssl:false are local-only and cannot be deployed. Prefer verified direct connectivity; consider explicitly selected session mode if direct access is unavailable. Validate the actual session_user/database/backend/transaction semantics. No automatic mode, owner credential or service-role fallback.
5. Approve private binding retention. Initially retain all rows and uncertainty; create no new deletion job or cron. Before active use, specify bounded growth, monitoring and safe terminal-only retention with reconciliation. Deleting proof must never revive a claim or authorize retry.

Use the exact tested Postgres.js **4.3.0** as the proposed dependency, with frozen reviewed deployment locks; do not introduce a different driver merely because a documentation example uses it. Its hosted TLS/lifecycle/Edge behavior still requires testing.

Supabase's general guide recommends transaction pooling for serverless workloads. This protocol needs a retained checked-out connection and proven identity throughout its transaction; the first proposal deliberately evaluates direct/session connectivity rather than assuming a generic pool example proves that contract. Endpoint, username and mode must come from project Connect settings. Configure full certificate/hostname validation and fail on invalid trust, wrong hostname or non-TLS fallback; do not reset an existing project database password or change global TLS/pool settings. [Connection guidance](https://supabase.com/docs/guides/database/connecting-to-postgres), [Edge client pattern](https://supabase.com/docs/guides/functions/connect-to-postgres).

## 4. Proposed code/publication surface — later approval only

| File/surface | Intended future change |
|---|---|
| supabase/functions/_shared/hosted-marketing-handoff.ts (new proposed path) | Real TLS driver and retained-transaction adapter implementing the accepted HandoffSession contract; no Docker imports or generic SQL endpoint. Minimal redacted health logging; no credentials/addresses/bodies/tokens. |
| supabase/functions/send-approved-outreach/index.ts | Lazily supply that factory to the existing handler only after complete configuration checks. No eager network initialization when off. |
| supabase/functions/send-approved-outreach/handler.ts | Move the off-control gate before history recovery. Prove off means no finalization/claims/reservations/provider calls or new handoff sessions. Preserve authorized recovery behavior on explicitly permitted paths. Preserve webhook authorization and existing eligibility checks. This change is proposed, not implemented here. |
| send-approved-outreach/deno.json and deno.lock | Exact new driver import and frozen transitive graph; no lock bypass. |
| Local tests/evidence | Hosted-transport/TLS, lifecycle, disabled-path, permission, rollback and capacity tests; data-free current-schema replay. |
| Database migration/reversal artifacts | Generate only after actual installer/baseline and object decisions are known; exact named-object diff, bounded DDL locks and failure assertions. No blanket push of unrelated pending migrations. |
| Secrets | Proposed server-only names: EDDY_HANDOFF_DATABASE_URL (new dedicated credential only), EDDY_HANDOFF_EXPECTED_DATABASE, EDDY_HANDOFF_EXPECTED_SESSION_USER, EDDY_HANDOFF_EXPECTED_ENDPOINT and EDDY_HANDOFF_RUNTIME_ENABLED (strict false/absent default). Any expected cluster identity is finalized from preflight. No existing database/key reset, no browser NEXT_PUBLIC variable, no full environment export. No new provider keys. Exact names/values and strict parsing require local review before installation. |

Preserve email.ts, marketing-delivery.ts, marketing-handoff.ts, other workers, Website UI, game/server/host code, cron definitions and Vercel guard unless a separately reported defect requires a new approved scope. Deploy at most the reviewed approved-outreach worker, never all shared-helper consumers. A Supabase worker deploy is independently controlled; the Vercel Git guard does not authorize or prevent it.

## 5. Verification and approval sequence

No stage below is executed by this plan. Each stage returns evidence and a stop/go result before the next authorized action.

1. **Fresh read-only preflight.** Confirm the explicit Website project and actual deployed source; read only catalogs, ACL/RLS/view/trigger definitions or their hashes, role/membership attributes, exposed-schema settings, migration/object collision metadata and aggregate session/wait counts. Project only approved non-secret control flags for a before/after hash. Never query pg_authid, role passwords, credentials, complete system_config, message bodies, named contacts/tasks or raw active-query text. If needed for the proposed recovery-order change, request only a separately enumerated aggregate count of accepted-but-unrecorded attempts—no IDs, recipients or bodies—and obtain an owner decision on any legitimate repair backlog before changing its automatic behavior. Do not call claim, preparation, authorization, settlement, recovery or the worker. Confirm shared writer ownership and controls/guard remain off. Stop on unexpected dependency or baseline drift.
2. **Local hosted-package preparation/replay.** With preflight metadata, produce exact SQL, privilege/role diff, TLS adapter and non-destructive rollback. Replay all 50 restricted scenarios and 32 original regressions with the adapted identity/installer model; add failure rollback, NOLOGIN/connection-limit and TLS positive/negative cases. Verify original bodies/ACLs/controls and frozen dependencies. Run affected worker regressions, types/lint and deployment bundle checks. Preserve failures; resource-heavy stages sequential. Return package for explicit application/publication review.
3. **Positive hosted staging proof, only with separate scope.** Use a separately authorized isolated hosted test database/project with fictional records and a fake transport. Confirm costs/ownership before provisioning anything paid. No real provider key; block real transport at the harness boundary. Prove the same transaction/lock, both stop orderings, exact approval/capability, loss/no-resend, identity boundaries, slow receipt, rollback and bounded capacity in the actual runtime. **Do not enable shared production flags or reclassify shared QA contacts as production to get a positive test.** Without an isolated hosted venue, this stage stays BLOCKED.
4. **Dormant database installation, only if separately approved.** Recheck the exact baseline immediately before apply; assert name collisions absent, use one reviewed transaction and bounded lock/statement timeouts, install dependency packages A+B atomically. Leave the new principal NOLOGIN/passwordless, controls and worker unchanged. Catalog verification must match the exact approved diff; unrelated principals and game objects unchanged. No real record updates to manufacture a positive test.
5. **Bounded restricted-login connection probe, only if separately approved.** Securely create the dedicated credential, enable this new LOGIN with the approved diagnostic limit and use one short-lived connection. Verify TLS, session/database identity, read-only SELECT 1, effective privilege and private-schema exposure metadata. Test direct table denial using a constant-projection/zero-row read rather than SELECT *; do not call existing business functions. A failed connection/permission is a stop, never a privileged fallback. Close the connection, verify no idle transaction and return to NOLOGIN/revoke the diagnostic secret by default. No worker deployment, claims, test contacts or provider access.
6. **Disabled worker deployment review.** Only after the preflight/transport/package proof and separately approved publication: deploy the exact selected worker with adapter activation disabled and lazy connection creation. The off gate must precede history recovery. Fresh tests/evidence must show zero original-record changes, finalizations, claims, reservations, provider requests and new handoff connections on the off path, including fixtures with accepted-but-unrecorded history in isolated tests. Do not run the old deployed handler as a harmless probe. Verify deployed source hash, controls, cron states and Vercel guard, with no bulk deployment.

**Stopping point:** hosted capability may be verified while marketing remains off. Budget/contact/message approval, enrichment, actual sending, nurture/follow-up scheduling and the 50-prospect beta remain separate decisions. All five production findings and seven Phase 2 deferrals stay OPEN; this adapter proof does not close broader cancellation, historical delivery or launch obligations.

## 6. Acceptance evidence required

- Exact source/SQL/ACL/role/policy/migration hashes and reviewed installer/project/endpoint binding; unchanged original object/approval/receipt/control metadata.
- Permitted restricted session plus denied direct data access, escalation, browser/API exposure, wrong session/JWT/token/source/campaign/payload and cross-transaction reuse.
- TLS verification failures are safe; one checked-out connection retains PID/full transaction/lock across fake invocation and bounded receipt reading. Uncertain outcomes remain held; no automatic retry.
- Shared-writer trigger compatibility/latency, recursive suppression, rollback/deadlock handling and baseline owner/admin behavior preserved. No testing with Ashley, Alina, Ngoc or existing tasks/Gmail incidents.
- Frozen driver dependency graph, affected source/regression checks, resource/session cleanup, zero provider traffic and exact disabled-state no-write proof.
- A bounded capacity/retention decision before any active deployment; per-isolate pool size alone is not a global cap.

The local tested defaults remain reference inputs: 5s queue/connect, 8s query backstop, 1s cancellation; adapter default 500ms lock wait, 2s SQL statement, 5s idle-transaction and 3s whole handoff. Race tests use explicitly larger local lock/handoff inputs. These are not claimed hosted performance settings. Validate them against the real network and runtime without silently enlarging deadlines or weakening no-resend rules.

## 7. Rollback and safe failure

Before commit, any failed assertion/DDL/permission check rolls back the one installation transaction; verify no partial new objects or temporary grants remain. Do not use CREATE OR REPLACE against an unexpected existing function to force a match.

After commit, the default recovery is **disable and preserve**, not destructive uninstall:

1. Keep sending/enrichment/worker adapter activation off. Remove the new login's broker EXECUTE, set it NOLOGIN and revoke/rotate its dedicated secret. NOLOGIN alone does not end existing sessions; drain the exact new-role sessions within approved bounds. Only separately authorized cancellation/termination of those positively identified sessions is allowed, never a global backend kill.
2. Treat any interrupted handoff as uncertain. Preserve original attempts, claims, bindings, approvals, messages, receipts and reconciliation tasks. Do not expire tokens, clear uncertainty, restore approvals or resend to make rollback look clean.
3. Revert only the selected worker to its recorded prior artifact if needed; retain the guard and every off control. Verify zero new-role sessions/idle transactions and unchanged real controls/records through scoped approved metadata/integrity checks.
4. Retain database objects while claims/bindings exist. No DROP CASCADE, DROP OWNED, REASSIGN OWNED or shared restore. Complete removal needs a new, dependency-checked named-object reversal and evidence that no state or other application depends on it. Removing the two shared BEFORE triggers itself requires the writer/handoff-drain check and approval; existing inbound triggers must remain intact.

Private binding retention is not an automatic cleanup authorization. No new cron or maintenance principal is added in this plan.

## 8. Open inputs and recommended next approval

Still needed: fresh metadata/source/control baseline, verified project Connect endpoint/mode/role identity, real installer grant capability, shared-writer compatibility confirmation, an isolated hosted fake-transport test venue, capacity/retention choices and exact deployment/rollback artifact. No secrets should be pasted into chat. These are package/preflight inputs, not reasons to broaden account privileges.

**Recommended next scope: bounded read-only hosted preflight plus local exact package preparation for review.** No role/secret creation, SQL application, contact writes, worker invocation, push, merge, deployment or activation is implied by accepting this document.

Current public documentation was checked on December 22: [Supabase changelog](https://supabase.com/changelog.md), [roles](https://supabase.com/docs/guides/database/postgres/roles), [connection options](https://supabase.com/docs/guides/database/connecting-to-postgres) and [Edge connections](https://supabase.com/docs/guides/functions/connect-to-postgres). The relevant [CLI v3 change](https://supabase.com/changelog/supabase-cli-v3) means future tooling must be version-checked/pinned and commands discovered with --help; no automatic CLI upgrade or guessed remote target. [Explicit Data API exposure changes](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically) reinforce checking actual grants/exposed schemas rather than assuming defaults. These docs do not certify this project's connectivity or permissions.

All restrictions remain: Stripe simulated; enrichment, sending, social publishing, Reddit/ad writes and scheduling off; deployment guard/crons unchanged; named records/tasks/Gmail unchanged; gameplay/game server/host excluded. No hosted change, push, merge, deployment or provider activation in this planning checkpoint.
