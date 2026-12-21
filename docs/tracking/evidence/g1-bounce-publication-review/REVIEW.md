# G1 and bounce recovery — publication review only

**Prepared for owner review. Nothing published, applied, activated or newly tested against hosted services.** Enrichment/sending remain off. These are two separate releases; neither grants permission for the other or for outreach.

## Exact changes

| Release | What changes | What does not change |
| --- | --- | --- |
| G1 database permission | Remove only authenticated TRUNCATE on public.leads, with frozen metadata pre/post guards and a migration-ledger receipt if separately approved. | No data DML, role membership/owner/RLS/policy/trigger edits, broader privileges or whole-directory migration run. Service/owner/CRUD rights preserved. |
| Website bounce route | One runtime file: src/app/api/resend/webhook/route.js. Two tests: existing route.test.js and new recovery.test.js in that directory. | No database migration, worker/composer/cadence/brand/dependency/config/credential/scheduler changes. No outbound activation. |

G1 proposed mutation: `REVOKE TRUNCATE ON TABLE public.leads FROM authenticated;`

- Exact SQL file: `devtools/g1-production-package/review-artifact/20261218175923_g1_authenticated_leads_truncate.sql`
- SHA-256: `cf2e7a084547d06727b5022cd870b9ee8d948d9badbb09f22fae0a346edf5eb9`
- Project: `cutcpkegxwhnafrvfbcd`; database/executor postgres; expected relation OID101914 from the captured baseline. The connector's exact project argument and fresh identity receipt must enforce project binding; the SQL alone cannot prove project identity.
- Frozen read-only verification SQL and desired metadata: devtools/g1-production-package/review-artifact/post-verify.sql and expected-after.json. No file was changed for this review.

Bounce before/after behavior:

| Situation | Before | Proposed fix |
| --- | --- | --- |
| Bounce receipt saved, suppression fails | May acknowledge success; duplicate retry returns immediately without repairing suppression. | Return500; exact signed duplicate can repair the missing stop. |
| Same receipt ID with different content | Duplicate acknowledged without checking original. | Load immutable original; mismatch409; no replay of the conflicting payload. |
| Duplicate source unavailable | No original verification. | Return500 and hold recovery rather than invent a match. |
| Message or deliverability write fails | Error ignored. | Return500 so processing can be retried; preserve prior successful stop. |
| Older delivered/bounced event replays | Could overwrite a terminal status. | Preserve bounced/complained status; complaint cannot be downgraded to bounce. |
| Failed mandatory bookkeeping | Initial receipt could be mistaken for completion. | No success acknowledgement until the required route effects succeed. Existing processed_at is not redesigned as a reliable completion journal by this fix. |

The selected three-file patch is `bounce-selected-files.patch.gz`, decompressed patch SHA-256 `7d6f3a672c147199fdf90a7210d9f6b3fda4693abb2c6058ee1f13662756fc8c`. The patch is losslessly gzip-compressed to preserve unified-diff context bytes. REVIEW_MANIFEST.json lists each source before/after hash. One runtime module, two test files. Node's built-in util import adds no package dependency.

## Source promotion boundary

The patch freshly passed git apply --check and applied byte-for-byte to locally recorded main `0328633a24c025b3e234681f157be5069556bfad` in a disposable source directory, which was removed. Cached origin/main has the same local value; **no network fetch or fresh GitHub/Vercel state was checked**. This is source compatibility proof against that cached baseline, not a merge/deployment approval or a build of a newly reconciled release branch.

Do not deploy this entire development worktree or merge all its unpublished history. It contains separately scoped local I1/I2 experiments, tools, evidence and plans. A future candidate must start from the freshly confirmed approved remote/live Website baseline and include only the three selected bounce source files plus explicitly reviewed evidence/status documentation. Revalidate helper/dependency compatibility, required GitHub checks and build after reconciliation. If the live baseline differs materially, stop and review the resulting exact diff rather than overwrite it.

G1 is a separate single-file manual database application, not a Vercel release. Keep its SQL in the guarded review-artifact location unless a separately reviewed migration-history/source reconciliation decision moves it. Do not replay other migrations or copy the fictional fixture into production. Supporting harnesses/receipts remain local evidence unless specifically included in a later source-publication manifest; no inactive local interface is an application dependency of this bounce patch.

The local vercel.json retains git.deploymentEnabled:false and its exact three cron definitions, SHA-256 `d0503596a77987f2d5b0f0a2221f42ab2770f6a0126893ee05def78166f2484c`. Git publication/merge must not be treated as deployment permission. Fresh platform-side deployment behavior still needs verification before a future push. A later manual preview/promotion requires its own approval. No current guard or cron edit is proposed.

## Evidence already available

- 7 newly added failing assertions before repair,3 passing; original failure retained.
- 13 signed-route tests after repair, including real Svix verification on fictional payloads and mocked database side effects.
- 1686 Website tests/150 files, normal/strict types, scoped lint and supported Webpack build PASS at the local code checkpoint.
- 8 fresh isolated PG17 groups PASS after Docker recovery: exact captured hook source enabled during G1 revoke, source/rows preserved, unique receipt, suppression rollback, concurrent single suppression and terminal predicates.
- Frozen package, source/guard/cron integrity and owned cleanup PASS. No code changed since those results.

Historical passing results are not relabelled fresh. No new runtime test, hosted probe, provider delivery, remote-source check or schema application was run for this documentation/patch preparation. Prior standalone G1 tests have their own recorded scope; none certify all shared RPCs. Current remaining gaps include real route/PostgREST integration and deployed verification, plus provider-retry exhaustion/durable reconciliation and dispatch-time race controls.

## Proposed verification and approval gates

### 1. Separate exact source publication decision

Approval would need to identify the selected bounce patch/source hashes and allowed evidence/status files, not authorize a wholesale branch merge. Before any push: refresh approved remote baseline/merge requirements and compare guard/crons read-only, create the exact isolated candidate and rerun required source checks. If source changes, preserve the old manifest and obtain review of the revised payload. Push/PR/merge, any preview deployment, public promotion and G1 database application are distinct actions. None is authorized now.

### 2. Positive bounce verification in an isolated end-to-end environment

This is a **remaining release gate**, not completed by the mocked route plus representative SQL tests. Use the actual Next route, real Supabase client and PostgREST against an explicitly approved disposable database. A local existing QA stack is preferred; a hosted preview/test environment needs separate exact approval. No new paid branch/project or credential/provider action without authorization.

The environment must be independently verified as fictional/owned before requests. It must have no real contacts, provider API credentials or production signing key. Both supported Supabase secret-key variables must be unset/replaced with QA-only credentials so a higher-priority inherited production key cannot override the QA key. Use one QA-only signing secret; no test bypass endpoint, anonymous grant, fabricated production provider event or weakening of signatures. Do not print keys or database application values in logs.

Use labelled single-recipient .invalid fixtures and synthetic receipt/message IDs. Test these real route/database cases:

1. Valid signed hard bounce or complaint persists its original receipt and one suppression; message status and deliverability check acknowledge success.
2. Inject a suppression persistence failure only in the owned fixture:500, original receipt retained; exact replay repairs it with one receipt/stop.
3. Inject message-update and deliverability failures separately:500, earlier stop survives; retry safely completes.
4. Duplicate replay and concurrent recovery preserve uniqueness and existing stops; raw source is not overwritten.
5. Same signed receipt ID/different payload:409; no effects on another recipient. Original lookup failure:500.
6. Real PostgREST interpretation of the .or predicates preserves bounced/complained states while normal/null delivery advances. Confirm auth/schema privileges, not only SQL equivalents.
7. Invalid/tampered signature:400 before database access. Soft/transient behavior retains its reviewed policy. No external provider is called.
8. Clean up only owned fixtures and verify absence; preserve immutable source evidence and all failure receipts.

This gate may use the already built candidate only if its source/baseline matches; do not silently start a hosted preview or schema setup from this plan.

### 3. Website promotion and non-writing production checks

After exact manual Website deployment approval, promote only the verified approved baseline+patch build; preserve the guard and crons. Record source/artifact hash and provider deployment receipt. READY/HTTP200 alone is not proof of exact code identity; unavailable provenance stays unverified.

Production verification should initially be metadata/provenance plus one unsigned POST to the webhook: expect400 with an already configured signing key, before database access.503 for missing signing configuration is a configuration HOLD, not a successful verification. No valid synthetic webhook against the shared production database is included. Positive functionality is proven in the isolated environment; normal provider events may be observed only under a separately approved read-only scope without named-record access.

Publishing this route changes passive handling of naturally arriving/retried provider events even while sending is off: it may repair suppression/delivery records and the existing deliverability function may safety-pause outbound. It does not enable sending or clear suppression. Do not promise that publishing a webhook has zero production side effects. A positive signed QA probe in shared production would create receipts/stops, invoke existing triggers and recompute metrics; that requires its own exact fixture, global-control impact and cleanup approval and is not proposed as the default check.

### 4. G1 fresh preflight, application and catalog-only verification

After a separate explicit database-change approval, use the existing bounded plan: up to10 metadata operations/180seconds/500 retained logical rows/256KiB, explicit read-only SQL,10-second statement/1-second lock deadlines. Confirm exact project/owner/executor, complete target snapshot matching the frozen original and captured hook digest/flags. Inspect only approved REVOKE-hook metadata/digests; new or changed hooks, role/grant/schema drift, wrong identity or missing evidence cause STOP. Old matches are not permanently fresh. No business row reads/counts/hashes or hosted destructive probes, even rollback-wrapped.

Apply the one reviewed SQL file through the approved migration tool with exact project/hash and migration-ledger effect. Candidate's precondition, one revoke and desired-state assertion are transactional; no broader revoke or compensating grants. Do not automatically retry timeout/unknown COMMIT outcomes.

Then, in a new read-only transaction within the separately approved post-check bound (up to5 operations/90seconds; same output/deadline/privacy limits), verify:

- authenticated direct/effective TRUNCATE false; anon false.
- Expected service/owner and all other privileges/grantors/options unchanged.
- Target owner, roles/memberships, structure, RLS/policies and trigger digests unchanged except the intended privilege delta; relevant platform hook metadata unchanged.
- Applied migration receipt/version and exact SQL checksum recorded; application deployment/guard/crons untouched.

Close only narrow G1 on complete evidence. This is not shared-function exploitability clearance, hosted reader activation or permission to change other elevated grants. Fresh hook metadata checks are manual review gates in this unchanged package, not new atomic global-hook guards; concurrent administrators remain a stated limitation.

## Stop conditions and recovery

Before release: any integration assertion failure, unexpected diff, target/credential mismatch, unapproved side effect or unavailable provenance stops progress. Preserve failures; do not weaken checks or change configuration to obtain PASS.

G1 before COMMIT: rollback on failure. Unknown outcome: bounded read-only reconciliation before another action. After an unexpected workflow issue, retain evidence and sending off; no automatic regrant of TRUNCATE, ownership/RLS changes or data restore.

Bounce release problem: preserve event/suppression evidence and keep sending off. A separately approved manual rollback can restore the prior approved Website payload, but that reintroduces the old recovery defect and is not permission for outreach. Never delete suppression rows/receipts to make retries pass or pretend rollback undoes processed events. Do not activate recovery schedules or manually replay real customer events under this plan.

## Decision requested at this review

Review the exact two scopes, their evidence and the isolated route/PostgREST verification gate. Current recommendation is **GO for scope/package review, HOLD for execution until the applicable fresh-baseline/integration and exact approvals are satisfied**. No permission is requested to enable enrichment/sending. The50-prospect plan remains10/15/25; budgets, contacts and exact messages remain separately gated. All five original production findings and seven deferrals remain OPEN; this partial repair does not close the wider nurturing launch.

All current restrictions preserved: enrichment/sending/social/Reddit/ad writes/monitoring/scheduler activation off, Stripe simulated, named contacts/tasks/Ashley/Gmail and gameplay/server/host untouched. No production calls, push, PR, merge, preview, publication, migration application or activation this assignment.
