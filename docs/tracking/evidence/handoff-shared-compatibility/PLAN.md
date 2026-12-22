# Shared-database compatibility and hosted adapter plan — read-only

Recommendation: GO to review a narrowly scoped local adapter/schema replay proposal; NO-GO for hosted installation, deployment, enrichment or sending. This assessment is not implementation authorization.

## What was checked
On December 22 UTC, bounded BEGIN READ ONLY transactions inspected the established Website backend cutcpkegxwhnafrvfbcd (shared Teamtastic Games project, us-west-2). Project ACTIVE_HEALTHY, PostgreSQL 17.6. No sending/claim/settlement function was executed. No message/prospect/task rows or secret values were retrieved. Only a projected operating-control row, catalog definitions, role/table metadata, function hashes and aggregate session counts were read. Seven existing relevant function bodies and target trigger definitions were hashed; source definitions retained in the metadata receipt are code, not conversation contents.

| Check | Result | Limit |
|---|---|---|
| Required schema | All 41 referenced columns present across the handoff dependencies | Existence is not a hosted execution test. |
| Attempt and draft constraints | Attempt statuses include pending/blocked/uncertain/accepted/recorded; exact receipts required for accepted/recorded. Draft sending state exists. | Recovery behavior needs full-schema replay. |
| Recipient normalization | Both prospect and suppression normalized addresses are generated lower(trim(email)), matching proposed lock normalization | Alias/identity changes outside supported writers retain the documented boundary. |
| Proposed object names | Claim table and four functions absent; no existing proposed-name collision found | No installation performed. |
| Table access | anon/authenticated lack SELECT/INSERT/UPDATE on all eight checked objects; service_role has expected access and schema USAGE | Metadata evidence, not new live authorization calls. View DML ACL reporting does not establish view updatability. |
| Existing protections | RLS enabled on checked tables; attempt table has service-only policy. Existing claim/begin/settle/finalize functions are invoker, empty search path and server-only EXECUTE | Preserve these definitions and ACLs; do not add public/browser grants. |
| Trigger coexistence | Existing messages AFTER INSERT inbound processing and BEFORE UPDATE timestamp trigger; no current suppression-list user trigger. Draft evidence/escalation guards remain in place | No trigger chain was executed; positive/negative tests must be isolated. |
| Before/after integrity | Control hash and seven function hashes unchanged; locally recomputed target trigger-definition hash matches final live hash | No named-record hash reads were needed or made; no claim of a new named-record integrity sweep. |
| Operating controls | Outbound off; prospecting, nurture/follow-ups, manual/phase3 enrichment, social master/LinkedIn writes, Reddit approval, Google/Meta writes and advertising monitor false | Other restrictions preserved by no changes; no scheduler/provider/Stripe/game operation. |
| Connections | max_connections 90; snapshot 22 current DB sessions, zero idle-in-transaction | Snapshot only; neither spare-capacity proof nor a pool allocation approval. |

The controls hash excluding the existing incident-monitor cursor is 9822d50420194bbb3503cfc4fd16d2af before and after. Target trigger hash is 6c651b4c7509e63320a86473f2f7aa20. The proposed handoff SQL remains unapplied. The original five production findings and seven deferrals stay OPEN.

## Findings that shape the adapter

1. **Connection identity is a prerequisite.** Existing service_role is NOLOGIN and bypasses RLS. A service API key is not a Postgres login. No designated handoff login was verified; no role matching the handoff name was found. No secret values were inspected and no connectivity probe was attempted. The deployment environment, endpoint and credential design remain unverified.
2. **The classification view has broader dependencies.** production_record_classification_status is security_invoker=true and joins leads, bookings, prospects, clients, deals, tasks and the latest-classification view. A new narrow database role cannot simply be granted SELECT on this view and assumed to work. Do not turn off invoker security, broaden grants across client/game data or make the new functions definer to clear a permission failure.
3. **Reply processing has real side effects.** The existing AFTER trigger stops pending/active/paused sequences, rejects unsent drafts, cancels old follow-up tasks, applies negative-reply suppression, updates prospect state and creates the owner-review task. The proposed BEFORE lock must coexist with this exact path, including recursive suppression inserts. Catalog inspection alone cannot certify lock ordering, rollbacks or ingestion retry behavior.
4. **Existing recovery may restore a proved-no-send draft.** settle_marketing_email_attempt distinguishes blocked from uncertain and can restore a sending draft to approved only for blocked outcomes; uncertain attempts remain held. Replay the complete path with committed replies and the durable handoff claim. Do not clear/expire a token or hold to obtain a passing retry. This is an identified verification obligation, not a newly demonstrated defect.
5. **Writer inventory is bounded.** Stored SQL matching and Website source review identify Gmail insertion, Resend suppression writes, the inbound trigger and existing delivery/finalization writers. External jobs or another shared-system application cannot be ruled out by this scan. No certification of excluded game/server/host writers is implied. Cross-application ownership confirmation remains a gate before shared-table triggers.

## Proposed adapter design — requires separate implementation approval

Use a server-only PostgreSQL driver with one checked-out connection per handoff. Prefer a direct TLS-verified connection if reachable; otherwise explicitly selected Supavisor session mode. Copy the endpoint from the project Connect settings, not a guessed region/host. No REST RPC-only implementation or release-between-check-and-send path. This proposal does not assert that all transaction pools are incapable of transactions; the accepted dedicated-session protocol will first be validated using direct/session mode.

The current Supabase Edge guide demonstrates jsr:@db/postgres Pool with an explicitly checked-out/released connection. Evaluate that driver locally, then pin an exact reviewed version and frozen dependencies before implementation; no package is installed by this assessment. Preserve the HandoffSession interface and existing Resend HTTP client. A driver socket is never shared concurrently between handoffs.

### Role decision must precede hosted credential setup

Recommended target is a dedicated NOINHERIT, non-owner, non-BYPASSRLS login with the minimum reviewed handoff privileges. The existing artifact grants only service_role and is therefore not yet a complete custom-role installation package. A least-privilege proof must cover both RLS and the security-invoker classification dependency chain. If it needs broad direct access to unrelated client data, stop and return an explicit permission/helper design amendment for review. No helper, grant, role membership, policy or SECURITY DEFINER change is implicitly authorized here.

Do not default to the postgres owner login or grant SET ROLE service_role merely to make the adapter work. Reusing service_role would preserve the existing backend model but gives the dedicated connection broad RLS-bypass power and requires an explicit separately reviewed security decision. Local tests can demonstrate the accepted service-role behavior without creating a hosted login. No production credentials need to be shared in chat.

### Connection lifecycle and limits

- Fail before draft claims when capability/configuration is missing; keep disabled-state early returns unchanged.
- Check out one verified connection, start READ COMMITTED transaction, set local reviewed statement/lock/idle deadlines, identify database/user/backend/transaction, and invoke the exact authorization/lock function with parameterized values.
- Verify the same backend, transaction, recipient advisory lock and one-use claim immediately before invoking the existing transport. Consume the response within the 64KiB bound while retaining the transaction.
- Observe driver loss and query/transport deadlines; abort the in-flight operation where observable. A network failure can never prove a remote provider did not accept a message. Ambiguous outcomes remain uncertain and never automatically resend.
- Commit or roll back, then release only a healthy finished session; destroy broken or transaction-ambiguous connections. Never reuse one until transaction termination is verified. Cleanup failure must not turn into a success or retry.
- Proposed initial application pool bound is one connection per isolate, not a global cap. Add an explicit across-isolate/concurrent-worker capacity decision before hosted rollout. Start with the local adapter's 5s lock, 8s statement and 20s idle-transaction limits as test inputs only; those are not approved production values. Coordinate the 15s HTTP deadline with response streaming and whole-transaction deadline so a waiting Gmail stop cannot stall indefinitely.
- Record attempt ID, phase, denial/uncertainty, bounded duration and sanitized connection health. Never log connection strings, role passwords, full recipient addresses, email bodies, one-time claim tokens or magic links. Logs remain evidence, not sending authority.

## Proposed local acceptance checkpoint

After approval only, create a fictional full-schema fixture containing the exact accepted table constraints, generated columns, policies, relevant view chain and existing inbound/draft triggers. Install the review SQL solely into that owned isolated database; do not pull live records or run trigger tests on the shared backend.

Implement only the connection adapter plus narrowly necessary test harness. Test the real driver and exact coordinator, not boolean mocks: same PID/transaction/lock, stop-first zero transport, handoff-first correct commit ordering, reply/opt-out/bounce, nested suppression, concurrent workers, case-normalized recipients, UPDATE writers, rollback and deadlock victim handling, credential/role failures, denied client access, missing view permissions, lost token/results, process/socket failure, stalled/oversized receipt, aborted connection and exhausted pool. Use a fake provider exclusively.

Verify exact approval/identity boundaries, no receipt fabrication, no automatic resend, existing inbound processing and owner task semantics preserved with fictional records. Re-run 34 prior race groups, 369 Edge regressions and affected types/lint; add hosted-role/full-schema regression coverage. Check frozen dependencies and the deployment guard. Run heavy stages sequentially, preserve failures and clean owned resources. No new composer, dispatcher, scheduler, learning/backfill or gameplay work.

Deliver a local-only result and exact changed-file/SQL/privilege/rollback plan for review. A local PASS still does not authorize hosted installation or activation.

## Later hosted gates — not authorized now

Before any hosted SQL: fresh read-only schema/ACL/function/trigger/control baseline; confirmed shared-writer ownership; approved role and credential strategy; isolated permission and trigger replay PASS; exact migration and rollback approved. Apply only at an unchanged baseline with controls still off. Do not drop claims or clear uncertainty on rollback.

Before any worker deployment: explicit deployment approval and a scoped disabled-state check proving zero claims/reservations/provider calls. No bulk deployment of shared-helper consumers and no Website deployment. Any positive hosted test, credential creation, enrichment budget, contact approval, sending approval or provider activity requires its own scoped authorization.

## Documentation sources reviewed

- Supabase changelog: https://supabase.com/changelog.md (no relevant new breaking change identified for this read-only inspection; existing classification view exposure/role requirements remain relevant).
- Direct/session connections and endpoint selection: https://supabase.com/docs/guides/database/connecting-to-postgres
- Edge PostgreSQL client and checked-out connection pattern: https://supabase.com/docs/guides/functions/connect-to-postgres

These docs support the connection options, not proof that the actual hosted runtime/credentials work. The only hosted results in this assessment are read-only catalog/control checks.

No application or SQL implementation, production writes, named-record/task changes, provider action, push, merge to main, deployment or control change occurred. Guard/crons retained. Stripe simulated; enrichment, sending, social publishing, Reddit/ad writes and scheduler activation remain off. Ashley and Gmail incident/task unchanged; gameplay/game server/host excluded.
