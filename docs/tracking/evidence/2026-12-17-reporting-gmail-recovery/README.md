# Google Ads reporting and Gmail recovery — December 17, 2026

Local repair verification passed in the covered handler/test scope. **Not published, deployed, activated or live verified.** The actual Google Ads 403 remains unresolved; Gmail polling is currently healthy, and its historical incident remains open pending explicit recovery review. This is not production clearance or a new phase authorization.

Base: guarded main `48076ed531512d0362ec23566845a615f763c366`. Local branch: `codex/reporting-gmail-recovery-20261217`. Unrelated original-checkout edits remain untouched.

## What was diagnosed

| Area | Fresh saved evidence | Disposition |
|---|---|---|
| Google Ads | December 4–7 reports error-free; daily December 8–17 reports contain `google_ads_search_403`. Last successful customer identity matches the owner-selected account. | Current reporting failure; exact provider cause unknown. |
| Ads error handling | The reporting adapter discarded the provider error body and saved only HTTP status. | Reproduced and fixed locally: bounded, allowlisted reason codes now survive reporting failure receipts and account/inventory diagnostics. |
| Gmail operation | Source log 15012 failed December 5 at 02:45:08Z with HTTP 500. Next poll completed 02:50:03Z. At 18:06Z December 17, 3,639 subsequent completed polls and no subsequent failed poll are recorded. Mailbox healthy at 18:05:02Z, no last error. | Recovery evidenced; no current outage established. Poll success does not independently prove a new reply was delivered or classified today. |
| Gmail incident | Incident `35376cea-f064-473e-8785-72b2c3a89491` remains open. Its source mailbox matches the current verified mailbox. The collector has no Gmail-specific automatic recovery. One owner task is linked. | A historical recovery-review item, not proof of a continuing outage. No incident/task update executed. |
| Gmail read resilience | OAuth transient errors already retry, but Gmail profile/list/message HTTP 500/502/503/504 reads failed immediately. | Reproduced and fixed locally with three total read attempts and 1s/2s backoff. |

Google's internal reason for the historical 403 and 500 cannot be recovered from the retained status-only errors. No token, scope, project approval, manager/account permission, billing, or API version change is inferred as the cause. No new Google/Gmail/provider call was made. Current provider state is read from saved Website-owned database rows only.

## Narrow code changes

- `_shared/google-ads-error.ts`: parses at most 16 KiB, accepts recognized Google Ads failure/ErrorInfo reason codes only, deterministically selects a code, and discards messages, metadata, IDs and unknown values. Malformed/oversized errors safely fall back to the old status-only code. No success inference, retry, token change, or permission expansion.
- `_shared/marketing-performance.ts`: uses that safe code for failed Ads reports. Existing sync handler persists it as an error with empty metrics and HTTP 503; no fabricated costs.
- `_shared/google-ads-read.ts`: the existing selected-account/inventory read diagnostics use the same safe denial code. No new endpoint or provider activation.
- `ingest-gmail-replies/handler.ts`: bounded retries exclusively around idempotent GET profile/list/message reads on explicit temporary server errors. Authentication, identity checks, message persistence, deduplication, reply/opt-out classification and cursor completion semantics remain unchanged. 401/403/404/429 are not immediately retried; transport/parsing/database failures remain failures. Bodies are cancelled between rejected attempts. No send or schedule path added.

The code does not close incidents automatically. All new fixtures are fictional in-process database/provider doubles, not hosted rows or disposable containers.

## Test evidence and limitations

| Check | Result | Evidence |
|---|---|---|
| Pre-fix focused replay | 45 PASS / 5 expected FAIL; three transient read recoveries, exhausted-retry expectation and Ads reason retention reproduced | `before.log` |
| Post-fix original focused set | 50 PASS | `after.log` |
| Complete Edge suite with final source | 341 PASS / 34 files; includes 13 added groups over main's 328 | `edge.log` |
| Privacy/bounds/negative authorization/failed receipt/retry exhaustion/replay | PASS within complete Edge suite; no runtime network permission granted | Edge tests run `--cached-only --config=supabase/tests/deno.json --frozen --allow-env --allow-read=supabase/functions` |
| Website lint, normal types, all regressions, high audit gate | PASS; 1,550 tests / 142 files | `check.log` |
| Configured strict types | PASS | `strict.log` |
| Supported Webpack production build | PASS; no deployment | `build.log` |
| Changed runtime Deno lint | New helper, marketing adapter, Gmail handler PASS. Existing read helper has three pre-existing explicit-any findings, identical on main | `deno-lint.log`, `lint-baseline.log` |
| Additional frozen function-entrypoint verification | BLOCKED by pre-existing incomplete per-function dependency lock; identical main replay fails. No lock, checksum, assertion or integrity bypass applied. | `gmail-entrypoint.log`, `gmail-entrypoint-baseline.log` |

The shared runtime handlers are type-checked by the complete frozen Edge test suite. This does **not** replace the blocked complete function-entrypoint check. Reconcile that function lock and rerun before treating the release as fully verified. Existing CI's separate no-lock typecheck was not used to bypass this limitation.

Two preparatory command errors are retained separately: `deno check --cached-only` is unsupported (`edge-types.log`); using the test-only lock for whole entrypoints exposes extra out-of-scope dependencies (`entrypoints.log`). Correcting the invocation to the function's own frozen lock still exposes the real baseline lock gap. These are not reported as application defects or passing checks.

Unchanged warnings: Website image lint warning, moderate semver development advisory, Node module-register deprecation. No dependencies were installed/upgraded. Disk snapshot: 36 GiB available; resource-heavy checks executed sequentially; no Docker workload started. Swap query was unavailable under sandbox permissions; no environmental-stability certification is claimed.

## Integrity

`LIVE_READ_ONLY.json` records before/after equal protected prospect, company and task hashes for Ashley/Alina/Ngoc, and equal operating-control hash. The control hash excludes the background incident-monitor cursor and its update audit fields, since permitted scheduled jobs can advance them. It includes the actual operating switches. Enrichment, outbound/prospecting, social, Reddit, ad writes and ad monitor remain off. No production writes were submitted.

Website source, preview routes/composers, migrations, root and function/test locks, npm dependency manifests, CI, `vercel.json` and all three cron entries match guarded main. Stripe remains simulated; no Stripe operation occurred. Gameplay, game server and host dashboard are excluded and unchanged. Seven Phase 2 deferrals and five production safety findings remain OPEN.

No database fixture cleanup is necessary: none was created. Test/build outputs are ignored local artifacts. Raw failed verification logs are retained, not overwritten by reruns. Readable `.log` files normalize terminal line endings/trailing whitespace; `.original.gz` archives retain exact bytes indexed in `LOSSLESS_LOGS.json`.

## What remains before publication / live repair

1. Review this local candidate and reconcile the inherited Gmail function dependency lock without disabling frozen integrity checks; rerun affected entrypoint verification. No automatic publication follows.
2. Separately authorize publication of the two affected Edge functions (`sync-marketing-performance`, `ingest-gmail-replies`) and the diagnostic worker if its updated reason reporting is desired. A Vercel Website deployment is unnecessary for these adapter changes, and the Git deployment guard stays in place. Publishing has not been requested/executed.
3. After explicit permission for a read-only Ads diagnostic, capture the safe denial reason and correct only the demonstrated configuration/authorization problem. No reauthorization, credentials/scope change, campaign write or ad activation is currently performed or proposed as a proven fix. A known reason is not guaranteed: malformed, large or unrecognized responses deliberately remain generic.
4. Review the prepared historical Gmail recovery note. Explicitly approve any incident resolution and linked owner-task completion as a separate production-data action; no broad incident cleanup or automatic success-based closure.
5. Verify the next permitted scheduled poll/report outcome after any approved release; keep all send/provider activation restrictions.

## Sources consulted

- [Google Ads error details](https://developers.google.com/google-ads/api/docs/best-practices/understand-api-errors): HTTP status alone is insufficient to identify the precise denial; specific structured details matter. No blind retry of permission errors.
- [Gmail error handling](https://developers.google.com/workspace/gmail/api/guides/handle-errors): temporary server-error handling/backoff for reads.
- [Supabase changelog](https://supabase.com/changelog.md): scanned relevant current changes; no SDK/schema feature change introduced.

No formal checkpoint or live-provider acceptance is granted by this report. Local fixes are tested; publication readiness remains conditional on the explicit verification limitation above.
