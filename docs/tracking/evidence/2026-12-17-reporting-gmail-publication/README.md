# Reporting/Gmail release and one Google Ads diagnostic — December 17, 2026

**Published and source-verified. Google Ads account access remains blocked. Gmail polling after deployment passed.**

## Published scope

[PR #68](https://github.com/moveupwithmike/Teamtastic_Website/pull/68) merged as `2e977a086b7e78df93cdab195e102d73f9999bce` at 18:37:38 UTC. All three required PR checks passed. [Post-merge CI](https://github.com/moveupwithmike/Teamtastic_Website/actions/runs/50128287736) passed. The Vercel guard remains `git.deploymentEnabled=false`; all three crons are unchanged. GitHub deployments returned zero for branch/merge commits; the signed-in Vercel deployment view showed no results for both exact commit filters. No Website runtime deployment was started.

| Worker | Before → after | Verification |
|---|---|---|
| `check-website-provider-access` | 15 → 16 | Retrieved code equals reviewed upload; auth preserved; unsigned POST 401 |
| `sync-marketing-performance` | 29 → 30 | Same; current worker-specific older runtime helper intentionally retained |
| `ingest-gmail-replies` | 48 → 49 | Same; bounded GET retry change published |

Each deployment used only its exact reviewed file payload, project `cutcpkegxwhnafrvfbcd`, existing import map and existing `verify_jwt=false`. No environment, secret, migration, schedule, policy or control change occurred. The new helper was not propagated to advertising-safety or other unrelated worker bundles. All returned non-lock source files match the reviewed per-file checksums. Source exports omit lockfiles; the locks were included in the uploads and their frozen verification remains local evidence, not a claim about omitted server export bytes.

Two connector deploy calls returned internal server errors. Immediate source/version reads proved those live workers unchanged. One same-payload retry each then succeeded. Initial failures and retry receipts are retained in `WORKER_RECEIPTS.json`. Health coverage was complete with no critical health issue reported. No failed or ambiguous deployment was treated as a success.

Local preparation evidence remains: 341 Edge tests, all frozen entrypoint checks, checksum/missing-entry rejection; exact bundle tests 48 Gmail / 39 reporting / 30 diagnostic (shared checks overlap). Website 1,550 tests, types/lint/audit/build proof remains dated and CI is fresh. Existing maintenance warnings, seven Phase 2 deferrals and five production findings remain OPEN.

## Exact Google Ads result

One approved diagnostic ran at **2026-12-17 18:42:19 UTC**. The hosted customer-setting digest matched owner account **685-140-9318** without exposing setting values. The request body was exactly `{"providers":["google_ads"]}`. No broad `ads` alias, Meta, Apollo, Gmail, Reddit, news or AI check was invoked.

| Step | Result |
|---|---|
| Hosted required settings | Present; IDs syntactically valid; no manager ID configured |
| OAuth refresh | HTTP 200; passed |
| Ads OAuth scope | Present |
| Selected-account read | HTTP 403; **failed** |
| Safe provider reason | **`google_ads_search_403__customer_not_enabled`** |
| Ad mutations / external messages / prospects saved / enrichment | 0 |
| Internal audit receipts | Exactly **1**, `agent_log.id=18975` |
| Diagnostic retries | 0 |

The wrapper returned HTTP 200 and the audit row says `completed`; those record completion of the diagnostic, **not** successful Google access. The nested account read explicitly remains failed. The next automatic reporting snapshot was not forced; its last saved result still has the pre-release generic 403. No reporting success, campaign-cost access or ROI completion is claimed.

[Google's official error documentation](https://developers.google.com/google-ads/api/docs/get-started/common-errors) defines CUSTOMER_NOT_ENABLED as an account outside an enabled state, with incomplete signup or deactivation among possible causes. The exact underlying account state was not inspected in Google Ads, so neither cancellation, unfinished signup nor any billing cause is asserted. **Next step: review the selected account status/setup read-only in Google Ads.** Any activation, reauthorization, billing or campaign change requires separate scope/approval; none occurred here.

## Safe invocation and approval-review event

The CLI's settings response could not be used as a plaintext customer/credential source. That preflight stopped **before** any diagnostic HTTP attempt. Automatic approval review then rejected a proposed temporary settings file because it might expose a credential. The rejected action was not performed; the file does not exist. No credential file was written, and no secret was printed or added to Git.

The safer implementation kept the existing authentication secret entirely server-side: `net.http_post` read the one existing Vault value directly into its authenticated request. The query returned only request ID **77509**. Normal transient HTTP transport bookkeeping is separate from the single diagnostic audit receipt. No headers or decrypted secret were queried back. This was the sole signed diagnostic invocation; its result and the one audit row agree. Only read-only receipt/integrity queries followed.

## Gmail and protected data

The next naturally scheduled poll after worker v49 completed at **2026-12-17T18:45:06.571733+00:00**, log **18976**. The verified mailbox remains healthy with no last error. No manual inbox scan, synthetic incoming reply, email, task or named prospect update was initiated. This proves the ordinary poll completed after release, not that a temporary Google outage or a new inbound reply occurred live. Those recovery/opt-out scenarios retain fictional test evidence.

Fresh before/after protected prospect, company and task hashes match for Ashley/Alina/Ngoc. Operating-control hashes match, excluding only the permitted background incident cursor/update audit fields. The historical Gmail incident hash and its linked task hash also match; the incident remains **open**, with no task completion or recovery note applied.

Stripe remains simulated; enrichment, outbound/prospecting, social publishing, Reddit, ad writes and advertising monitoring remain off. Existing permitted polling/reporting schedules are unchanged. No gameplay, game server or host dashboard action occurred. No fixture/contact/task cleanup is needed; no QA data was created. Preserve the single authorized audit receipt.

## Disposition

- Release publication/source/auth verification: **PASS**.
- One diagnostic and receipt: **PASS for execution/evidence; provider account access FAIL** with CUSTOMER_NOT_ENABLED.
- Post-release Gmail scheduled polling: **PASS**.
- Incident/task preservation and protected controls/records: **PASS**.
- Google Ads reporting/account readiness and positive ROI attribution: **Partial / blocked by account status**.
- Historical incident closure, ad/account activation and later phases: **not authorized or performed**.

Status/evidence records are a documentation-only follow-up to the approved release. No additional runtime release or diagnostic is needed to publish them.
