# Restricted-login local proof

Local-only test infrastructure. No worker imports this adapter. No hosted URL, key, credential, migration or provider configuration is accepted. Reuses the unchanged ownership-verified private PostgreSQL helper and Postgres.js 4.3.0 from ../handoff-adapter-prototype. No dependency/lock changes.

permissions.sql is a **fictional-database package**, not a production migration. The harness binds its exact independently owned database name; installation also rejects non-fixture database/cluster identities. It creates a passwordless restricted LOGIN, a non-login executor, one private schema, two SECURITY DEFINER entrypoints and private transaction-proof bookkeeping. The harness sets an ephemeral password in memory only. It never installs into the utility container's existing database or shared hosted database.

adapter.mjs retains a real reserved connection, existing finite deadlines and loss/no-resend behavior. It cannot SET ROLE or fall back to the installer/service role. It calls only the two private broker operations for authorization/proof. The server still performs the accepted preparation/settlement through the unchanged service-role fixture path; the restricted connection cannot do those jobs.

verify.mjs derives its real-driver/race cases from the preserved prototype verifier, adding permission/RLS/isolation/security checks. All test prospects are fictional @example.invalid; positive eligibility/control values exist only in the independent fixture. All transports are fake and fetch is disabled. Existing originals, approvals and receipts in the fixture are hash-checked around denied operations; named production records are never read or modified.

Run sequentially from the worktree root with unused evidence paths:

```
node devtools/handoff-restricted-login/verify.mjs NEW_OUTPUT.json
deno run --config=devtools/handoff-adapter-prototype/deno.json --frozen --cached-only --deny-net --allow-run=docker --allow-env --allow-read --allow-write devtools/handoff-restricted-login/verify.mjs NEW_OUTPUT.json
```

Use the sanitized stage runner for resources/logs. No shared Docker restart, arbitrary container deletion or broad permission fallback. Failed/partial evidence is retained. If infrastructure becomes unstable, stop and preserve evidence rather than loosen assertions or timeouts.

Important boundaries:

- Single established Website pipeline/database only. No canonical account/tenant field is invented; multi-account authority remains unverified.
- Executor has broader internal reads needed by unchanged SELECT-* and invoker classification dependencies. Login has no protected-table access; exact grants/policies must be reviewed in the evidence.
- Private transaction_bindings stores attempt/backend/full transaction identifiers only; it has no token, message, recipient or provider key. Only a successful broker authorization inserts the proof, in the same transaction. The login cannot read/write it; a copied token or manually acquired advisory lock does not recreate proof in another connection/transaction.
- PostgreSQL builtins, catalog metadata and existing PUBLIC TEMP/CONNECT defaults are not a SQL firewall. No shared PUBLIC privilege is revoked. Hosted session pooling, TLS, total connection allocation and stronger resource restrictions need separate scope.
- No production or browser Data API endpoint is created. Browser-role SQL denials are tested; no hosted HTTP/PostgREST exposure or live provider behavior is certified.

Latest completed local verification: docs/tracking/evidence/handoff-connection-recovery/REPORT.md. The earlier blocked report at docs/tracking/evidence/handoff-restricted-login/REPORT.md is preserved historical evidence. Review the current report before any separate hosted proposal. Enrichment/sending/social/Reddit/ad writes/scheduling remain OFF, Stripe simulated, guard/crons unchanged; gameplay/server/host and named records/tasks/Gmail are excluded. No push/merge/deploy authorization.
