# Eddy inactive candidate — local acceptance report

**Recommendation: PASS for the inactive candidate's local scope. Main promotion and activation remain ON HOLD for separate human authorization.**

Candidate branch: `codex/eddy-inactive-candidate-20261217`. Starting main: `9644207d685f21fada1e3c12a132cae4ed945a36`; remote main was checked read-only and still matched during final verification. Accepted local implementation source: `236c63939b0dd1ba1ff8c7aaa38ca47452df1410`. The accepted source branch stays at documentation-plan commit `b937e01` with a clean worktree. Local main remains at its pre-existing `154d852`; it was not advanced.

## What this candidate contains

Nine passive TypeScript modules, approved-copy JSON, nine unit-test files, four fictional fixture helpers, one exact editorial test reference and two reconciled status files. The original 903-path selection is preserved in [SOURCE_SELECTION.json](SOURCE_SELECTION.json); [selected source hashes](SELECTED_SOURCE_HASHES.json) identify the 24 selected files and three narrowly adapted files.

No existing production source, existing test, package/lockfile, CI job, SQL migration, Edge function or runtime configuration was changed. No production route, Office composer or scheduler imports the new modules. The new modules are available as source for review; existing live previews retain their current implementation.

## Test separation and fixes

- `draft-preview/service.test.js` now tests the passive service directly. The revision case exercises `createConversationAwarePreview` through the same immutable-state helper and preserves its original/approval/candidate assertions.
- Three hook-specific declarations (six expanded cases) depend on the deliberately excluded local Office replacements. Their complete text is retained in [LOCAL_OFFICE_TESTS_RETAINED.txt](LOCAL_OFFICE_TESTS_RETAINED.txt), and the original complete suite remains unchanged on `codex/no-reply-voice-20261213`. They are not counted as passed candidate integration tests. Nothing was removed from main's test suite.
- `draft-preview-fixtures.js` retains only the fictional passive fixture. The unused mock Office adapter remains on the source branch. The split initially left an unused import; lint caught it and it was removed. The failed lint log is preserved.
- An additional expanded strict probe found the unchanged JavaScript renderer's default-null argument inference leaking into the new service's strict types. The candidate declares the existing string/null input interface at its new service boundary with an explicit cast; it does not change the JavaScript renderer or project compiler rules. The normal check, configured strict gate, full-strict new-TypeScript check and regressions pass. No drafting/hold/authorization rule was changed.

## Final verification on a fresh locked install

Node **24.24.0**, npm **11.19.0**, Next **16.4.6**. A fresh `npm ci --prefer-offline --no-audit --fund=false` installed the unchanged lockfile; final release gates were rerun afterward. Earlier results with shared dependency files are retained but are not substituted for the final locked-install results. No application credentials or environment files were copied. Optional test evidence-output flags were unset; Next telemetry disabled. Heavy stages ran sequentially, tests with two workers and Webpack with a 4 GiB Node heap limit. Every stage retains before/after memory, swap and disk readings in its `.stage.json` file.

| Gate | Final result | Evidence |
|---|---|---|
| Fresh locked install | PASS | `npm-ci.log`, `npm-ci.stage.json` |
| Full Website | **1,550 passed / 142 files; 0 failed** | `website-locked.json` |
| Existing main tests within full suite | **1,215 passed / 133 files**, all unchanged | `TEST_SCOPE.json` |
| New passive-library tests within full suite | **335 passed / 9 files** | `TEST_SCOPE.json` |
| Dedicated unchanged Office preview/routing replay | **150 passed / 7 files** before fresh install; covered again by final full suite | `previews.json` |
| Normal TypeScript | PASS | `types-locked.log` |
| Existing configured strict TypeScript | PASS; repository configuration unchanged | `types-strict-locked.log` |
| Additional full-strict new TypeScript | PASS; scope explicitly excludes checking legacy JS implementation | `types-passive-strict-locked.log`, `tsconfig.passive-ts-strict.json` |
| Lint | PASS, one unchanged image warning | `lint-locked.log` |
| Supported Webpack production build | PASS | `webpack-locked.log` |
| Existing CI high-severity dependency gate | PASS: 0 high/critical, **1 moderate semver advisory remains** | `audit-locked.log` |
| Production source graph / build traces | PASS: no existing-to-new import edge; no new source module in 116 available trace files | `IMPORT_GRAPH.json`, `BUILD_TRACE.json` |
| Existing preview/runtime/SQL/config integrity | PASS; current-main bytes preserved | `PREVIEW_INTEGRITY.json`, `FINAL_INTEGRITY.json` |

Counts overlap and must not be added together. The suite totals differ from the full local source branch because this is a different main baseline and deliberately narrower file selection. No unchanged main test was omitted. The scale unit fixtures include 0, 5, 200, 201, 202 and 1,000 total-record coverage cases; they are bounded projection/unit tests, not a fresh 1,000-row SQL load test.

## Failures and limitations retained

The original additional full-strict probe, which also checked inherited JavaScript implementation files, failed. After fixing the new service boundary, that broader probe still reports **42 diagnostics in the unchanged `office/first-contact-preview.js` and `office/social-brand-drafts.js` only**. Its final failed log is `types-expanded-js-final.log`. Those files match main exactly and are outside this inactive release's implementation changes. This is not a claim that all Website JavaScript is fully strict. The separately scoped TS-only strict check has `checkJs:false`; the required normal project check continues with `checkJs:true`, and the required configured strict gate is unmodified. No failed assertion or mandatory gate was weakened or reclassified as passed.

The unused-import lint failure and first strict-boundary attempts are retained alongside their successful final checks. No runtime authorization defect was found by candidate verification.

The moderate `semver` audit finding, existing image warning and inherited expanded-strict JS diagnostics remain follow-up maintenance items. `npm ci` also reported its existing unapproved install-script warnings; no install-script permission was enabled. No dependency changes were made to clear findings.

## What has not been verified or activated

This candidate intentionally includes no new database migrations, production account/tenant adapter, admin reader, local Office hook replacements, dispatcher, provider integration, writer or scheduler. The five local-only SQL migrations and their complete owned-database harness remain on the accepted source branch, outside this candidate. No database/container fixture was created, and there is no fixture cleanup to perform. Ignored dependency/build output belongs only to this candidate.

Earlier isolated database/concurrency/rollback evidence remains historical on the preserved source branch. It is not relabelled as a fresh candidate database run or proof of production integration. The adapted service boundary was tested here through fictional injected ports, not a hosted database. No production protected-record or control hash was read; source integrity is distinct from production data verification. No live browser sign-in/preview or email check was performed.

All seven Phase 2 deferrals and five production safety findings remain **OPEN**. V01/V02 original incident attribution remains **unconfirmed**. The earlier demonstrated QA diagnostic parser defect stays fixed on the preserved source branch; that database helper is not promoted by this candidate. A local inactive PASS does not close production safety findings or authorize live context-aware drafting or outreach.

## Status and next gate

The Markdown status table and JSON status records add a current dated inactive-candidate entry to current main. Existing main JSON fields remain unchanged; no stale whole-branch status replacement was copied.

The next step is owner review of this candidate's exact diff, limitations and evidence. No merge, push, PR, deployment or activation is performed. Confirm hosting triggers and refresh main before any separately authorized promotion; main changes invalidate the assumption that this candidate is still based on the current release.

Stripe remains simulated. Enrichment, outbound/prospecting, social publishing, Reddit and ad writes remain off. No business-provider calls, sending, scheduling, named prospect/task changes or production operations occurred. Gameplay, game server and host dashboard were not changed. No 3D, 3E, Phase 6 or unrelated implementation began.

Readable command logs normalize terminal carriage returns/trailing whitespace for Git checks. Complete original bytes are retained in `.original.gz` archives indexed and hashed in [LOSSLESS_LOG_ARCHIVES.json](LOSSLESS_LOG_ARCHIVES.json). No failed result was removed. This final adjustment changes documentation/evidence only.
