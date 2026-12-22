# Local handoff driver prototype — acceptance review

**CONDITIONAL PASS for the local prototype and relevant-schema replay. Hosted changes remain NO-GO.**

The real reserved-connection adapter passes 32 scenarios under both Node and Deno. The relevant schema replay preserves real constraints, normalized columns, classification views and inbound/draft trigger behavior. This is not a fully ready hosted adapter: the narrow login is intentionally denied until a least-privilege design is approved; hosted TLS, connection allocation and shared-application dependencies remain unverified. One early setup incident also retains an unknown cause. No production safety finding or Phase 2 deferral is closed.

## What changed

All executable additions are confined to devtools/handoff-adapter-prototype:

- adapter.mjs: a reserved-client HandoffSession implementation. It verifies the owned database/user/backend/transaction and actual recipient lock/one-use claim, holds the connection across the accepted coordinator and fake HTTP receipt, enforces bounded lock/transaction deadlines, aborts observed loss and discards uncertain connections.
- owned-driver.mjs: exact Postgres.js 4.3.0 client over a private owned Docker pipe. It accepts an ownership-verified local cluster, not a hosted URL or environment credential. No provider client or production configuration exists here.
- verify.mjs: real driver, existing delivery/coordinator helpers and fictional full-table fixture scenarios, including real lock waits and real PostgreSQL deadlock errors.
- schema-replay.sql, schema-metadata.json and index-function.sql: data-free capture and local replay of 35 relevant/foreign-key-dependency tables, generated columns, ordinary constraints/indexes, two security-invoker classification views, and seven relevant existing trigger definitions with their function dependencies. The approved handoff SQL is loaded separately from its unchanged review artifact, not migrated to production.
- package.json/package-lock.json and deno.json/deno.lock: isolated pinned dependency graphs; Website package files are unchanged. README explains repeatable local-only execution.

The ordinary table constraints on the handoff surface are retained. The unrelated dependency-only gameplay constraint trigger events_capture_scheduled_content is explicitly excluded, rather than copied as invalid ALTER TABLE ADD CONSTRAINT syntax or executed. No event rows or gameplay functions were exercised. Other unrelated application triggers/policies, complete Auth/game behavior and a full shared-system authorization replay are not certified. This is a complete captured **relevant handoff schema** test surface with those stated exclusions, not an export/replay of the entire shared Supabase application.

Positive-branch production classification/enabled fields exist only in the independent fictional fixture; they are not real production classifications or control changes. Existing backend behavior is simulated with the local service role. The proposed restricted login receives no service-role membership, bypass-RLS or owner authority; it remains denied on the invoker view's underlying dependencies and on handoff execution. No permission fallback, broad grant or new definer helper was used to turn that denial into a success.

## Fresh results

| Verification | Result | Evidence |
|---|---|---|
| Node real-driver replay | 32 PASS, 90.567s | driver-replay.json |
| Deno same scenarios, frozen cached dependencies, network denied | 32 PASS, 35.308s | deno-replay.json |
| Previously accepted private PostgreSQL race regression | 34 PASS, 44.649s | prior-race-regression.json |
| Edge regressions | 369 PASS, 16.698s | ../handoff-coordination/prototype-edge-regression.log |
| Affected Deno checks | PASS | ../handoff-coordination/prototype-types.log |
| Scoped ESLint | PASS | ../handoff-coordination/prototype-lint.log |
| New isolated dependency audit | 0 reported vulnerabilities | DEPENDENCY_VERIFICATION.json |
| Cleanup | PASS for complete runs; interrupted fixture separately verified removed | lifecycle receipts and INTERRUPTED_CLEANUP.json |

The 32 unique prototype scenarios were executed twice; they are not 64 unique requirements. Successful fake introduction delivery is finalized into actual fixture history exactly once. Tests exercise stop-first denial and handoff-first commit ordering for replies, opt-outs and hard bounces; the waiting stop is never called committed before it commits. Other checks cover original reply sequence/task/suppression behavior, excluded-domain approval rejection, four last-moment approval/payload/recipient/control changes, concurrent callers, socket loss before/during transport, stalled/oversized receipt, bounded pool reservation, PostgreSQL 40P01 rollback, normalized UPDATE writers, invalid credentials (actual 28P01), anonymous/authenticated denials and final controls off. No recall or automatic retry of an uncertain handoff is claimed.

The source hashes stored in both final runtime receipts match the exact current adapter, driver, verifier, schema and npm lock. All historical accepted evidence manifests remain intact. The PostgreSQL driver registry integrity matches the npm lock; Deno completed offline with its separate frozen lock. JavaScript runtime/type checks do not constitute a fresh full Website normal/strict/build run; no Website or production Edge source changed, so no unrelated Website build was repeated.

## Failures retained and narrow corrections

- Initial data-free SQL export attempts failed during fixture installation. Function-statement delimiters were corrected; an events constraint trigger was identified as excluded gameplay behavior; the fixture's actual UUID extension and exact immutable company-name index function dependencies were supplied. Constraints on the relevant tables were not removed or relaxed.
- A prototype cold-start queue limit was too short. Startup limits were made explicit (5s connection/queue, 8s query backstop); the handoff's own deadline, lock tests and a separate 200ms pool-exhaustion test remain bounded. These are local test inputs, not approved hosted settings.
- The real campaign foreign key exposed an invalid fixture seed order. The campaign is now inserted before the singleton config references it.
- Postgres.js v4's server-typed JSONB serializer exposed double encoding in both the new adapter binding and test RPC binding. They now pass objects as parameters; the exact original message comparison and approval contract were unchanged. Both final runtime replays validate successful exact-message handoff and changed-message denial.
- The initial concurrency harness reserved the only service RPC connection for its stop transaction, preventing the sender reaching the barrier. The harness now uses a separate stop connection and races barrier readiness against early sender completion. The stalled run was terminated specifically after identification; owner token, directory and postmaster identity were verified before removing only that fixture. The interrupted JSON remains historical running/partial evidence and is not counted as PASS; its termination stage receipt and independent cleanup receipt are retained.
- A subsequent attempt failed in an isolated setup subprocess before scenario 1. Its original wrapper discarded stderr; exact cause was not recovered. It remains an **OPEN infrastructure incident**, not a demonstrated application defect and not declared fixed by later passes. Later Node and Deno complete runs had no such failure. This limits unconditional acceptance; another occurrence must stop verification for diagnosis with the now-captured sanitized stderr/server diagnostics.
- One non-escalated process inventory used for recovery was denied by the filesystem sandbox; the narrowly scoped authorized recovery then succeeded. No shared Docker restart or broad process kill occurred.
- Node emitted an informational module-format warning for importing the existing .ts helpers. Website package type and accepted source were not changed to hide it.

Readable logs have only trailing blank lines normalized; matching lossless original gzip archives are retained where normalization occurred. No failure content or assertion was removed.

## Remaining requirements and next review

REQUIREMENTS.json identifies passed checks, blocked requirements and the excluded future scope. The significant next design decision is a least-privilege classification/authorization path for a dedicated database login. The existing view deliberately uses invoker permissions and reaches more tables than the recipient/attempt pair. Granting that login broad client-data access or weakening invoker/RLS protections is not an accepted fix. Return a separate permission/helper design for owner review before implementing any such amendment. The local service-role positive replay is not permission to deploy an owner/service-role database credential.

Hosted TLS certificate validation, actual endpoint/driver connectivity, across-isolate connection limits, ingestion latency/capacity, complete shared writer ownership and broader manual/global cancellation serialization remain outstanding. No production login, secret, new role/policy, SQL migration or deployed worker has been created. The actual worker factory remains unconfigured. No change was made to the existing coordinator, email helper, approved-outreach handler or SQL review artifact.

The five original production safety findings and seven Phase 2 deferrals remain OPEN. A 50-prospect sending beta is not approved by these results.

## Integrity and operating restrictions

Final read-only hosted verification at 2026-12-22T01:59:25Z found the original control hash unchanged: 9822d50420194bbb3503cfc4fd16d2af. Outbound remains off; prospecting and manual/phase3 enrichment false. The hosted handoff table, four proposed functions and prototype role are absent. Only schema/code metadata and projected controls were read; no prospect/message contents or named records/tasks were retrieved or written. No provider connection was made. Registry dependency retrieval/audit was development setup only.

The deployment guard and cron definitions are byte-identical; source manifests verify production source/Website/package/migrations are unchanged. Stripe simulated; sending, enrichment, social publishing, Reddit/ad writes and scheduler activation remain off. Ashley, Gmail incident/task, gameplay, game server and host dashboard remain unchanged/excluded. No push, merge to main or deployment occurred. This acceptance package is a local review checkpoint only.
