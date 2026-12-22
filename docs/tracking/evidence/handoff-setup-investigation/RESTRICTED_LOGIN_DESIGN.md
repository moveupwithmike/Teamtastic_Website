# Restricted-login permission design — review only

**Recommendation: review a narrow private broker design for a separate local-only proof. Do not implement it or create hosted roles yet.** This document contains no executable grant/migration package and grants no permission to deploy or send.

In plain English: the connection account should be able to ask “is this exact approved handoff still allowed?” without opening customer tables. A separate database role that cannot sign in would own the narrowly controlled checking functions. Those functions would return a decision and connection identity, not customer records. Introducing that privileged boundary requires explicit approval and security testing.

## Why the current restricted login is blocked

The accepted handoff functions are SECURITY INVOKER. They check an invoker classification view which depends on leads, bookings, prospects, clients, deals, tasks and classification records. A SELECT grant on the view alone is insufficient. Existing functions also use SELECT * into row variables on attempts, drafts, prospects and configuration. Thus simply adding column grants to the connection account cannot presently limit it to a harmless decision query.

The private fixture correctly denied classification access, direct handoff execution and SET ROLE service_role. This is a verified permission boundary, not a reason to add a broad fallback. No classification semantics, original evidence or approval rules should change to solve this setup problem.

## Options

| Option | Assessment |
|---|---|
| postgres/owner login or new membership in service_role | Reject as the default: unnecessarily broad authority and RLS bypass. |
| Grant the login direct reads across all view dependencies and handoff state writes | Reject as the default: the login could read unrelated customer information or manipulate state outside the guarded function. |
| Reclassify prospects in a cached table or remove invoker/RLS protection | Reject: stale or weaker eligibility would change accepted guarantees. |
| New private capability-scoped broker, with a non-login restricted owner | Recommended for a separately approved local proof; creates a new privileged boundary and requires explicit review. |

## Proposed roles and operations

Names below are proposals, not created objects.

| Principal | Allowed | Explicitly outside its authority |
|---|---|---|
| eddy_handoff_login | SQL connection to the specified Website database; execute the two private broker operations only | No protected-table reads/writes, no claim/token minting, approvals, scheduling, history editing, receipt settlement, provider keys or sending; no membership/SET ROLE to service_role, postgres or the broker owner. |
| eddy_handoff_executor | NOLOGIN, NOINHERIT, NOSUPERUSER, NOBYPASSRLS, not owner of protected tables. Own only the two broker functions. | No connection credential, schema/role administration, provider access or general dispatcher authority. |
| Existing server role | Preserve existing preparation, approval, reservation, settlement and history paths unchanged | No new activation, credential or policy change is implied by this design. |
| anon/authenticated/PUBLIC | No access to the new private schema/functions | No new API exposure or browser execution. |

The executor would need specifically reviewed SELECT privileges and matching RLS policies for the existing checks, execute on the exact existing lock/stop-reason functions, UPDATE(state) on the one-use claim and UPDATE(last_error) on the attempt. It does not need INSERT/DELETE or UPDATE of an approval, message, provider receipt, token, identity or attempt status. Existing SELECT * and classification-view dependencies make some internal read grants broader than ideal; enumerate these completely and prove they are reachable only through the guarded broker. Do not describe them as already minimal or approved.

Audit effective privileges, including inherited PUBLIC privileges and role memberships, rather than only direct grants. If unsafe inherited access is found, report a separate remediation scope; do not revoke shared PUBLIC rights as a side effect. In particular, no global TEMP/schema privilege revocation or existing-admin permission change is part of this proposal.

## Two proposed private broker operations

1. **Authorize/lock this handoff.** Accept only the existing attempt ID, one-use token and exact message snapshot. First validate the dedicated session identity and capability binding. Then call the unchanged accepted lock/recheck logic within the caller’s existing dedicated transaction. Return the existing policy decision plus backend/transaction identity; never return message bodies, recipient records, approvals or tokens.
2. **Verify this same transaction.** Revalidate that the same caller/backend/transaction holds the recipient lock and matching in-flight claim. Return a boolean/decision and connection identity only. This replaces the prototype's direct SELECT on the claim table for the restricted-login path.

The adapter's reserved connection, transaction lifetime and abort/uncertainty semantics stay intact. Neither function sends mail, approves a draft, reserves a send, schedules anything or settles a provider receipt. Possession of retrieved history or a historical approval cannot call these operations as permission to contact someone.

Missing/wrong/consumed capability or unverified capability lifecycle, changed identity, unknown account scope, malformed input or permission errors produce conservative HOLD/uncertainty. A proven no-handoff result must come from the unchanged accepted evidence checks; an exception must never be converted into no_handoff=true or retry permission. Token age is not authority to resend or clear a hold.

## Scope and identity binding

- Bind the token to its durable attempt, the actual source draft/prospect pair, prospective cold-outreach kind, active approved Website campaign and exact payload. Reuse the original source-backed classification, stop, revision and approval rules inside the held transaction. No caller-provided eligibility, approval or account flag is authoritative.
- The captured attempts/prospects/drafts have no canonical tenant/account column. Do not invent tenant isolation or infer account ownership from company domains or email text. This proposed role is for the established single Website pipeline/database only; campaign scope comes from trusted stored state. If multiple independent accounts must share this authority, stop and separately design a verified account binding before granting access.
- Authenticate the real database session principal. SECURITY DEFINER changes current_user to the function owner, so current_user inside it must not be mistaken for the connecting caller. Require the expected session identity; do not trust caller-controlled JWT claims, GUCs or application text. A session pooler may be used only after its identity semantics are verified, not assumed.
- The owner/executor must not become a general substitute for an existing server credential. The login receives no SET ROLE path to it and no permission to alter either function or its dependencies.

## New security boundary needing approval

The recommendation introduces two **SECURITY DEFINER** functions in a non-exposed private schema. Existing accepted handoff functions remain **SECURITY INVOKER**, and their classifications/holds remain unchanged. This is a proposed versioned entry-point/adapter change, not a silent exception to accepted permission contracts.

The new owner must not be postgres, service_role, a table owner or BYPASSRLS. Retain RLS; add only explicit executor-role policies after reviewing exact data needs. Use schema-qualified objects, a safe fixed search path with pg_temp last, no dynamic SQL and parameterized values. Create and restrict the functions atomically so the default PUBLIC EXECUTE grant is never exposed. Review overloads/default arguments and prevent temp/schema shadowing. No public REST alias or Data API schema exposure.

These precautions follow [PostgreSQL 17's SECURITY DEFINER guidance](https://www.postgresql.org/docs/17/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY) and [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security). They are design requirements, not proof that an unimplemented broker is secure.

## Proposed next local-only acceptance checkpoint

After separate approval, prepare an exact privilege/role/RLS/object diff and implement only the private broker and restricted adapter entry points in an owned fictional database. No hosted credentials or production SQL.

Required tests:

- Valid exact approved attempt succeeds with the restricted login; no owner/service-role fallback.
- Direct table reads/writes, role escalation, function alteration, arbitrary SQL endpoints, token enumeration, token minting and provider-history edits remain denied.
- Wrong/missing/reused token, wrong source/prospect/campaign/database/session identity and changed payload/approval hold before transport.
- Temp-object/search-path/overload manipulation cannot affect decisions; direct anonymous/authenticated and public REST access remains denied.
- Verify original invoker function bodies/ACLs and owner/admin rights are unchanged except explicitly reviewed grants to the non-login executor. Confirm it is not a table owner and has no BYPASSRLS or login.
- All prior lock orderings, reply/opt-out/bounce, uncertainty/no-resend, connection-loss, receipt bounds and actual driver tests pass with the new restricted role. Demonstrate positive and negative RLS behavior; preserve original messages, exact approvals and receipt lineage.
- Scope failure must not reveal unrelated records; return minimal decisions. Any unprovable multi-account boundary stays BLOCKED.
- Verify finite connection/transaction timeouts, cleanup, resource use and source/guard integrity. No actual provider or scheduler activity.

Do not call the role ready until both permitted and denied access pass. If security-invoker view dependencies still require unacceptable internal privileges, return a separate prospect-only classification design/equivalence proposal; do not rewrite the view or add caches in this checkpoint.

## Owner decisions requested before implementation

1. Approve exploring the two private SECURITY DEFINER broker operations as a new, narrowly reviewed exception, leaving existing invoker functions untouched.
2. Approve the dedicated non-login owner/restricted-login model and an exact local privilege/RLS proof; no broad service-role membership or RLS bypass.
3. Confirm this next proof remains limited to the existing single Website pipeline; no new cross-account authority is inferred.
4. Keep any later hosted role/secret creation, SQL installation, connectivity/TLS/capacity tests, deployment and actual sending under separate approval.

No part of this document is implementation or production approval. Enrichment, sending, social publishing, Reddit/ad writes and scheduler activation remain off; Stripe simulated. Guard and all other restrictions, including gameplay/server/host and protected records/tasks/Gmail, stay intact. All five production findings and seven deferrals remain OPEN.
