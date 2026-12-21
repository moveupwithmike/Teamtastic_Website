# Focused route/PostgREST and fresh main checks — PASS

The owner requested these two remaining checks, with no prolonged broad testing, publication, production application or activation. **12 integration groups passed in14.848seconds; fresh GitHub main compatibility also passed. No application defect or runtime code change was needed.**

## Real route/database path tested

The unchanged src/app/api/resend/webhook/route.js and src/lib/server/supabase-admin.js were copied byte-for-byte into a minimal private Next16.4.6 dev/webpack application. Existing installed dependencies were reused by symlink; there was no package install, download, lock or source edit. The fixture scaffold contains only local layout/page/config necessary to serve the route, not game/host or other Website flows.

Requests used real Svix signatures and a private signing secret. The actual helper constructed a real Supabase client. A transparent loopback gateway removed only the normal /rest/v1 prefix and forwarded the HTTP method/query/body to real PostgREST14.1. It did not fake a query, result, failure or signature. PostgREST switched to the actual local service_role from a private signed QA JWT, connecting over SCRAM to an independent owned PG17 cluster. No anonymous table grants, production key, cloud URL, provider token, email API or remote Supabase connection was used.

Two temporary owner-labelled containers reused cached immutable image IDs with pull=never: a utility container holding the private cluster and a PostgREST container sharing its network namespace. Only REST was mapped to a random127.0.0.1 host port; PG listened on private loopback. Original QA services and all game/server/host containers were not changed. Fixture tables use labelled .invalid recipients; service permissions/RLS and private failure injection are in fixture.sql. They are representative route/database contracts, not a claim of exact hosted schema/policy/trigger identity.

| Group | Fresh result |
| --- | --- |
| Valid signed hard bounce |200; source receipt, suppression and bounced message persisted. |
| Exact signed duplicate |200/duplicate; one source and one stop remain. |
| Conflicting signed source ID |409; other recipient gets no suppression. |
| Invalid signature |400; no receipt inserted. |
| Suppression DB failure then retry |500 with source retained; after private fault removal, same signed receipt repairs once. |
| Message-update failure then retry |500; earlier stop preserved; exact retry completes once. |
| Deliverability RPC failure then retry |500; exact retry repairs bookkeeping without duplicate source/stop. |
| Receipt access denied |500; immutable source preserved; exact original-reader error handling also covered by prior unit tests. |
| Soft/transient bounces |200 without a permanent suppression entry. |
| Real PostgREST terminal-state filters |Old delivered replay cannot erase bounce; complaint cannot be downgraded by bounce. |
| Concurrent signed duplicate requests |Both complete safely; exactly one receipt and one stop. |
| Operating controls |All fictional master/prospecting/enrichment/outbound controls remain disabled; no global production metrics exist in this fixture. |

The12 groups use multiple requests (including expected400/409/500 responses). Those negative responses are passing safety assertions, not discarded failures. No production webhook, customer message or actual delivery was generated. No runtime defect was found, so existing13-unit/1686-Website/type/lint/build suites were not rerun. The only added code is this local verifier/fixture; scoped verifier lint passes. Previous production build evidence remains historical; this framework integration is dev/webpack, not proof of a newly deployed production bundle.

## Fresh main compatibility

Read-only GitHub API returned main `0328633a24c025b3e234681f157be5069556bfad` for moveupwithmike/Teamtastic_Website. A second read after the test confirmed the same SHA. No object fetch was needed because the commit already existed locally. No local main, remote branch or working checkout was advanced.

The exact gzip-archived selected three-file patch freshly passed git apply --check, applied in a disposable source directory, and produced bytes identical to all three tested candidate files. The Supabase helper, test helper, package.json, package-lock.json, Vitest config and vercel.json match that fresh commit. The deployment guard and cron definitions are unchanged. The disposable source directory was removed. This replaces the earlier cached-main-only limitation, but is not proof of current Vercel payload identity or approval to publish.

## Cleanup, time and evidence

Private Next process group stopped; a fresh socket check confirms its listener is closed. Local gateway closed. The two owner-labelled containers were removed after label checks, and a fresh filtered Docker listing confirms zero remain. Private-cluster shutdown/directory/socket cleanup passed; fixture secrets and temporary app/env files were removed. Existing QA utility containers were retained unchanged. Resource snapshots and redacted local server logs are preserved. The final integration stage took14.848seconds; child RSS accounting is not total Docker/Next memory.

No .env, provider credentials or signing tokens are retained in evidence. Exact route/helper SHA-256 values, cached image IDs, source patch hash, check commands and expected HTTP behavior are recorded. Nonempty terminal output is losslessly compressed. The initial10-group pass is preserved. A second focused pass added the two remaining checklist cases and null-status filter coverage; it passed12 groups in14.848seconds. No application fix or broad suite rerun occurred. No setup/application failure occurred in either pass. Named contacts/tasks/Ashley/Gmail were not accessed; no production data/control hashes are claimed.

## Current release decision

**PASS for the two requested checks.** The actual-route/PostgREST local verification gap and fresh-main compatibility gap are now closed within their stated scope. Neither changes production or authorizes it. The G1 SQL and the one-route/two-test bounce patch remain byte-identical to the reviewed packages.

A next exact publication decision may review those packages using this added evidence. Before any future push/promotion, retain separate source/Website/database approvals and action-time baseline checks. G1 still needs fresh target/hook metadata and explicit application permission; no hosted revoke or destructive probe occurred. Website promotion still needs artifact provenance and separately approved non-writing signature-denial verification. No synthetic valid webhook against shared production is authorized.

All five original production safety findings and seven Phase2 deferrals remain OPEN. Provider retry exhaustion, durable reconciliation, dispatch/cancellation races, global three-touch enforcement, business-day cadence and verified operational threading are not solved by this focused pass. Fifty-prospect10/15/25 planning remains, but credit budget, contact lists and exact messages are unapproved. Enrichment/sending/social/Reddit/ad writes/monitoring/scheduler activation remain off; Stripe simulated. Guard/crons and gameplay/server/host unchanged. No push, PR, merge, deployment, production application or activation.
