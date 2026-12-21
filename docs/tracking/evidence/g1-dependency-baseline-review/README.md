# G1 dependency confirmation and refreshed baseline — read-only review

**Fresh baseline: PASS. Website source recheck: PASS within lexical scope. Owner confirmation: recorded. Production application: HOLD. G1 remains OPEN and unchanged.**

The current instruction authorizes further read-only dependency confirmation and a fresh baseline, not application, new implementation, source publication or activation. No production or candidate change was performed.

## Confirmed this run

1. The owner answered **“No known job or manual process does this.”** This records no known tool/person/process intentionally emptying all leads. It is an owner statement, not a claim of exhaustive platform or excluded-system review, and is not approval to change permissions. The earlier unknown response was clarified and is superseded by this answer.
2. The same343 Website-only source files have matching SHA-256 hashes. All three lexical pattern controls pass; no obvious direct leads TRUNCATE, generic SQL execution endpoint or request.sql-style source path was found. The protected intake path uses its existing server-side admin client and SELECT/INSERT. No game/server/host repository or source was opened. No live endpoint, composer, cron or business function was run.
3. Fresh production metadata reconfirms the target/project, owner/executor, full ACL and effective rights, role ancestry, table structure, indexes, constraints, policies and target trigger digests. The two complete snapshots are equal to each other **and to the frozen package's original baseline**. No package regeneration or guard weakening was needed.
4. The tested package remains byte-identical, SHA-256 `cf2e7a084547d06727b5022cd870b9ee8d948d9badbb09f22fae0a346edf5eb9`. Effective authenticated TRUNCATE is still true; anon false; service/owner rights remain as recorded. This is evidence before application, not a successful revoke.
5. Target-related dependency catalogs were summarized by catalog/type, without dependent business names, raw definitions or application rows. Shared-role metadata shows the existing authenticated/service ACL references and owner reference. No target lock wait was observed at collection time. These are structural/catalog facts, not proof of every operation a function might perform.

**Bounds:** five operations (project identity plus four read-only SQL calls), 86.945 seconds, 372 logical retained metadata rows, 60769 projected-result bytes. Saved pretty receipt file 127379 bytes, below256KiB. Original180-second/10-operation/500-row budget was not reset. Each SQL call had explicit read-only transaction mode,10-second statement/1-second lock deadlines and fixed catalog search path. The last call only identified the already detected REVOKE hook; it occurred after the two target snapshots and was not another atomic whole-review snapshot. Collection stopped afterward. No record reads/counts/hashes, DML, privilege changes, task/contact/Gmail reads or provider actions.

## Specific unresolved hook check

The catalog summary detected one enabled ddl_command_end hook potentially reached by REVOKE:

- Hook/function: `extensions.pgrst_ddl_watch`; event trigger name `pgrst_ddl_watch`.
- Function owner: `supabase_admin`; SECURITY DEFINER false; trigger tags unrestricted (null), enabled for normal origin.
- Body metadata fingerprint: `13ad6c2de901981ef320c4c3fd688d80`; ACL digest `43e6bd9baba6b6f263870746b37dc583`.
- No extension membership was returned for this hook/function. Ownership/name are not proof of origin or benign behavior.

PostgREST documents a function with this name as a schema-cache housekeeping example. That official example filters command tags and requests cache reloads; this is reference behavior, not a verified statement about this installed function. [Official PostgREST schema-cache documentation](https://docs.postgrest.org/en/stable/references/schema_cache.html#finer-grained-event-trigger).

The existing metadata-only boundary does not establish the installed function's implementation/semantics. We retained identifiers/flags/digests only; no hosted function body was returned or hook invoked. Therefore do not label this hook unsafe, broken, harmless or identical to the example. This is a concrete verification gap before applying the DDL, not a new confirmed application defect. The tested package's target-table snapshot does not cover this global event-hook definition, so its passed target guards do not close this gap.

A bounded next scope should verify only this identified platform hook against an authoritative known-safe implementation, using an approved exact source/digest comparison or read-only review of that single function body. No invocation, temporary disable, modification, broad function-body export, shared business-source scan or game/host access. If body review is approved, redact any unexpected sensitive content and stop on scope expansion. Record the reference version, semantics for REVOKE and potential side effects, and include its relevant metadata in a future change-window verification scope. Do not change the reviewed package automatically.

Database dependency catalogs are not an exhaustive record of function-body references; PostgreSQL documents that some function bodies' dependencies are not tracked. Accordingly, no catalog-only “nothing depends on this permission” claim is made. [PostgreSQL17 dependency-tracking documentation](https://www.postgresql.org/docs/17/ddl-depend.html).

## What remains before application

- Verify the one installed platform hook's REVOKE behavior within an explicitly approved narrow read-only scope. No confirmed legitimate authenticated TRUNCATE workflow was identified in the permitted evidence; unknown external/excluded paths remain a scope limitation rather than an invented affirmative dependency.
- Obtain explicit approval for the exact candidate hash, project, executor, metadata-ledger effect and bounded post-commit verification. A future fresh baseline is required at that actual change window; today's match is not permanent authorization.
- If unrelated drift, unexpected dependency or uncertain outcome is discovered, stop. No automatic wider revoke, replay, regrant, trigger disable or production test.

Prior20 fictional package checks,81 Website tests and lint remain **historical passing evidence**, reused only because candidate/source bytes and relevant saved assumptions were checked unchanged. No executable change justified rerunning the same suites here. No new fixtures were created. Accepted local G1 and plan/package evidence remain immutable; no new blanket acceptance or production closure is claimed.

## Restrictions and stopping point

Status table updated; report ready for owner review. All seven Phase2 deferrals and five original production findings remain OPEN; this hook gap does not silently alter those lists. Tasks/Ashley/Gmail unchanged and unaccessed. Deployment guard/crons and runtime/source/migrations/locks unchanged. Stripe simulated; enrichment, outbound, scheduling activation, social publishing, Reddit and ad writes/monitoring remain restricted; no switch was queried or changed. Gameplay/server/host excluded. No production changes, push, merge, deployment or activation.
