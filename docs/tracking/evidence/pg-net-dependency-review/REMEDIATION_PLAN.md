# pg_net dependency review and permission-remediation plan

**Read-only review complete within its stated scope. GO for plan/managed-owner feasibility review; NO-GO for hosted permission changes or a handoff login.** This is a proposal, not an approved migration. No network function, scheduled job, trigger or provider operation was executed. No hosted grants, objects, controls, records or schedules changed.

## What we found

| Area | Fresh metadata finding |
|---|---|
| Installed extension | pg_net 0.19.5, registered in public, not relocatable; owner supabase_admin. No move/reinstall proposed. |
| Privilege surface | One net schema, 12 routines, two tables and one sequence: **16 objects**. PUBLIC has schema USAGE, routine EXECUTE, full table privileges and sequence SELECT/USAGE/UPDATE. |
| Existing principals | **32 database roles** currently have net schema access and all 12 routine EXECUTEs. The sampled queue/response/sequence effective rights are true for all 32. Full names and role/membership flags are saved, without passwords. |
| Stored callers | **25 direct lexical candidates**, including Website automation, lead notifications, manual enrichment, lifecycle/booking dispatch, a private cleanup dispatcher and a managed grant helper. Seven indirect lexical edges add possible wrappers. These are source-name/hash/owner observations, not executions. |
| Trigger | One direct candidate: public.leads_notify_after_insert invokes notify_new_lead(), owned/executed as postgres through its definer function. No additional trigger on the one-hop wrappers was found. |
| Scheduled jobs | **50 total, 44 active**, all recorded with execution username postgres. **19 jobs reference direct/one-hop candidates; 15 active, four inactive.** No raw command, URL, header or job secret was returned. |
| Network worker setting | Database postgres; pg_net.username postgres. No worker health/restart function was invoked. |
| Managed lifecycle hook | Enabled issue_pg_net_access event trigger on CREATE EXTENSION calls extensions.grant_pg_net_access(). Its source mentions dynamic GRANT, PUBLIC and net schema USAGE. Creation/recreation may restore defaults; upgrade behavior was not executed or proven. |
| Current authority | postgres is not a member of supabase_admin, cannot SET ROLE to it, and has neither schema USAGE grant option nor routine EXECUTE grant options on net. BYPASSRLS/CREATEROLE are not object ownership. A supported managed-owner action is required. |

Important version detail: the installed **12 net routines are SECURITY INVOKER**, not definer. Current documentation examples describe some HTTP routines as definer. This plan uses the actual installed 0.19.5 catalog, not an assumed template: preserving only function EXECUTE while revoking the required table/sequence rights could break invoker callers. [pg_net documentation](https://supabase.com/docs/guides/database/extensions/pg_net), [PostgreSQL grants](https://www.postgresql.org/docs/17/sql-grant.html).

The catalog reports nine direct internal dependencies (types, sequence/default, index/toast), but does not establish the stored application call graph. PL/pgSQL strings, dynamic SQL, indirect wrappers and external clients are not fully captured by pg_depend. Lexical matches can include comments or references that are not actual calls; they are candidates, not proof of live traffic. No queue, response, request body, header, credential, event/game record, contact or task contents were inspected.

## The compatibility issue

Simply removing PUBLIC access could stop existing notifications, reply polling or reports. Keeping PUBLIC leaves the proposed handoff login with networking powers outside its two broker operations. NOINHERIT and a direct REVOKE from the new role cannot subtract PUBLIC rights.

The recommended first change is a **compatibility-first carve-out**, not a cleanup of every existing role:

1. Freeze and freshly verify the exact existing 32-role roster, memberships, all 16 object ACLs/owners, routine signatures/bodies, extension version, defaults, lifecycle hook, job hashes and controls. Both handoff roles must still be absent. Abort on drift or concurrent role/extension maintenance; do not quietly include a new role.
2. Through a **Supabase-supported managed-owner mechanism**, explicitly preserve the existing PUBLIC-derived rights for the approved frozen existing principals. Keep every original direct grant, grant option, ownership and membership unchanged. Do not grant new grant options, CREATE, role membership or BYPASSRLS. Do not create a broad membership group.
3. In the **same transaction**, remove only the matching PUBLIC rights on these 16 net objects. Explicit preservation happens before removal, with no committed permission gap. Do not touch PUBLIC rights elsewhere.
4. Compare complete effective and grant-option matrices before/after for every frozen principal; all must match. The two future handoff roles are explicitly excluded from the preservation roster. After their separately approved creation, they must lack net schema access, all 12 routine EXECUTEs, table/sequence rights and escalation paths.
5. Keep all automation and sending controls as found/off. Do not enable a handoff login, create its credential or deploy a worker as part of this remediation. Return the installed ACL comparison for owner review first.

PROPOSED_PERMISSION_TRANSITION.json contains the exact **provisional preservation roster and object/privilege inventory**. Owner/platform acceptance of that roster is still required. Including an existing role does not assert it is a necessary caller: it retains a capability that role already has today, preventing an unverified access reduction in this release. A later least-privilege cleanup of existing roles is a separate review.

This preservation strategy reduces reliance on knowing every external SQL client: a client using an unchanged existing role retains its effective object access. It still does not prove every runtime path, future principal or extension upgrade is safe. Scope remains the established shared project; no cross-application owner sign-off or game execution is inferred.

## Exact proposed privilege transition

All changes below require the managed owner, explicit approval and rehearsal. **No executable mutation SQL is generated or run in this checkpoint.**

| Object category | Preserve for approved frozen existing roles, then remove from PUBLIC |
|---|---|
| net schema | USAGE only. Keep existing owner CREATE/grant-option rights intact. |
| Twelve exact net routine signatures in the inventory | EXECUTE. Preserve existing owner/grant-option entries. No signature, owner, body, search path, default argument or SECURITY INVOKER change. |
| net.http_request_queue and net._http_response | Their current PUBLIC SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER and MAINTAIN privileges. Do not change RLS, rows, ownership, schema or indexes. |
| net.http_request_queue_id_seq | SELECT, USAGE and UPDATE. No sequence reset or value read. |

All 16 objects are owned by supabase_admin. Do not attempt to overcome the present connection's lack of authority, retrieve a managed-owner password, grant postgres ownership/membership, or run trial DDL against hosted. Ask for the supported platform route first. Supabase documents supabase_admin as its internal administrative role. [Supabase roles](https://supabase.com/docs/guides/database/postgres/roles).

Neither the managed CREATE EXTENSION hook nor existing global defaults is changed here. The observed explicit global default rule is postgres-created functions executable by postgres only; that rule does not guarantee the managed extension's lifecycle grants. Supabase must confirm how the approved net-specific policy persists across creation/recreation/upgrades. Do not disable the hook or install an automatic override/event trigger on our own.

Before any later extension maintenance, require a read-only policy check and operator coordination. Afterward, verify owner/version/signature/ACL/role/hook matrices before handoff capability may be used. If PUBLIC access reappears or a new routine/principal is unreviewed, keep the handoff path disabled and return to review. This plan adds no cron, automated privilege repair or monitoring activation.

## What must stay unchanged

- Every current principal's effective rights and original grant options; existing role memberships and attributes.
- All 50 job definitions, command hashes, schedules, active flags and execution usernames. In particular, no Gmail poll, lead notification, daily report or existing job is manually invoked to test this plan.
- All function bodies, trigger attachments, HTTP parameters, routing and source hashes; queue/response data and sequence state.
- The extension owner, version, schema, installed lifecycle hook and platform worker settings.
- Enrichment/sending/social/Reddit/ad-write/scheduling activation controls, deployment guard/crons, Stripe simulation, named contacts/tasks/Gmail incident, gameplay/game-server/host code and behavior.

The four inactive matched jobs are send-approved-outreach, draft-sequence-followups, send-scheduled-event-email and website-advertising-safety. Other matched jobs are already active; the inspected prospecting/nurture/enrichment feature flags remain false. No activation is inferred, and metadata is not a fresh zero-provider-call execution certificate.

## Rejected shortcuts

- Revoke only schema USAGE and declare success: object EXECUTE/DML ACLs would still remain PUBLIC, which does not meet the explicit object-level restricted-role proof. Cached/existing-session behavior also needs deliberate testing.
- Revoke only the three HTTP entrypoints: internal response/worker routines and direct request/response/sequence access remain in scope.
- Preserve only postgres or the visible cron caller: manual service-role and managed/webhook/external callers could be broken.
- Broadly revoke all schema/functions across the project; alter RLS/ownership on managed tables; convert invoker routines to definer; drop/reinstall/move pg_net; change game or platform hooks.
- Add service_role/postgres membership to the handoff role, expose a generic SQL proxy, weaken broker policies, or clear uncertainty to get a passing test.

## Required next verification — not performed today

**Stage A: platform feasibility and owner review.** Confirm that Supabase supports this exact ACL transition on pg_net 0.19.5, how it is executed by the managed owner and retained through lifecycle changes, and whether all frozen principals can safely receive explicit preservation grants. Confirm a coordinated role/extension maintenance window. The support question in SUPPORT_QUESTION.md is a draft only; it has not been sent.

**Stage B: authorized isolated permission rehearsal.** Model the exact role/ACL/owner attributes without real credentials; preserve existing direct grants and all rights/grant-option combinations. Test all 32 existing roles × 16 objects and their membership/SET implications before/after; prove unchanged rights. Test new login/executor absence of net rights, PUBLIC and future-unapproved-principal denials, role-roster drift, added overload/routine drift, grant failures mid-transaction and exact rollback. No real provider calls. If using the real extension for functional tests, require a separately approved isolated venue with blocked external egress and a local fake receiver; never copy production queue rows or secrets.

**Stage C: broker regression and hosted package review.** Rerun the 50 restricted-login scenarios and original handoff regressions with the post-remediation permission environment; test callable-function and direct-table denials independently of namespace lookups, and the preserved exact approval/lock/transaction/no-resend contract. Reconcile installed identity/TLS, Data API exposure, capacity, retention and the worker bundle/off-gate issues from the earlier hosted review. Prepare exact managed-owner apply and differential rollback artifacts only after Stage A/B evidence. No removal of the existing blocked-install guard without a new explicit review.

**Stage D: separately approved atomic change and metadata-only verification.** Recheck the frozen baseline just before application. No role/extension maintenance may race the transition. Apply only the reviewed grant preservation and PUBLIC removal. Compare effective privilege/grant-option/role/source/job/control matrices and prove no handoff role is active. If any comparison fails, roll back the transaction. Do not run network requests or real cron jobs as a hosted verification shortcut.

A local permission matrix pass is not a live dispatch test or approval to enable Eddy. All five existing production findings and seven Phase 2 deferrals remain OPEN.

## Rollback design

Before commit, a failed grant/assertion must roll back the whole transaction, with no partial permission loss. Do not split preservation and PUBLIC removal into separate commits.

After commit, rollback must first keep both future handoff principals NOLOGIN/disabled, revoke their new broker access and drain only their positively identified sessions if they were later introduced, under separate authority. Restoring PUBLIC would otherwise restore their unwanted networking powers. Preserve all attempts, claims, bindings, receipts, queues and tasks; never clear holds or resend.

The managed owner then restores only the exact pre-change PUBLIC ACL entries and reverses only newly added explicit preservation entries, using the recorded grantee/grantor/privilege/grant-option delta. Do not remove an original direct grant or reset owner/default permissions. Guard rollback against role/version/ACL drift; if drift exists, quarantine and return a revised named-object plan rather than force a blanket restore. Recheck all old-role privileges, sources, schedules and off controls. No queue deletion, sequence reset, DROP CASCADE, extension restart or database restore.

## Evidence and limits

BASELINE.json and FINAL_BASELINE.json contain role/ACL/source-hash/job metadata only. They are stable across this read-only review, including all 32 roles, 22 membership entries, 25 direct lexical candidates, 12 net functions, the trigger, all 50 job hashes/states and worker settings. ADDITIONAL_METADATA.json records the lifecycle hook and indirect candidates; DEFAULTS_AND_AUTHORITY.json records why current postgres cannot perform the owner change. CALLER_COMPATIBILITY.json links job names to candidate routine signatures and contains the projected effective-rights matrix. No raw source bodies, cron command text, URLs/headers, queue/response rows, contact/task records or passwords were returned.

Static/lexical dependency scans have documented blind spots. Absence of a catalog edge does not prove no dependency. No live HTTP, job, lead-trigger or game execution was performed. No hosted privilege or runtime functional compatibility test is claimed. This turn runs document/count/hash reconciliation only; the real permission tests above require separate implementation approval.

Public docs were checked, including [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net), [Cron](https://supabase.com/docs/guides/cron), [roles](https://supabase.com/docs/guides/database/postgres/roles) and [GRANT](https://www.postgresql.org/docs/17/sql-grant.html). Version-specific installed metadata takes precedence over example assumptions. No platform/CLI/extension upgrade was attempted.

**Next recommendation:** obtain owner review of this preservation strategy and the Supabase-supported managed-owner route, then authorize isolated modeling/tests. Until those gates are met, hosted remediation and the restricted-login installation remain NO-GO. No support message has been sent; no hosted change, push, merge, deployment, provider dispatch or activation occurred.
