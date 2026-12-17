# Reporting and Gmail — publication review

**Prepared for owner review only. Nothing pushed, merged, deployed, invoked or activated.** Source fixes: `457fc02` and `a194750`. Remote GitHub main was read directly and remains `48076ed531512d0362ec23566845a615f763c366`. All operational restrictions and the Vercel Git deployment guard remain in force.

## Exactly what needs publishing

There are two separate publication actions: putting the reviewed source/evidence on GitHub main, and replacing three named Supabase Edge worker bundles. Neither is authorized by this preparation request. A Website/Vercel runtime deployment and database migration are unnecessary.

| Target | Current live version read during preparation | Proposed change |
|---|---|---|
| `check-website-provider-access` | 15 | Preserve safe Google Ads denial reason codes; include its verified dependency lock |
| `sync-marketing-performance` | 29 | Preserve safe denial codes in failed reporting receipts; include its complete dependency lock |
| `ingest-gmail-replies` | 48 | Retry explicit transient Gmail GET server errors at most three times; include its complete dependency lock |

Only Website-linked shared project `cutcpkegxwhnafrvfbcd` is in scope. Its display name is not a target selector. No gameplay, server or host worker is included. In particular, do **not** redeploy `enforce-advertising-safety` even though it imports the shared Google Ads module: existing deployed bundles are independent, and the advertising monitor stays off.

The source delta through `a194750` is exactly **74 paths: seven runtime/function-lock paths, four tests, and 63 documentation/evidence paths**. This review adds documentation/evidence only. The seven functional/lock paths are:

1. `supabase/functions/_shared/google-ads-error.ts`
2. `supabase/functions/_shared/google-ads-read.ts`
3. `supabase/functions/_shared/marketing-performance.ts`
4. `supabase/functions/ingest-gmail-replies/handler.ts`
5. `supabase/functions/ingest-gmail-replies/deno.lock`
6. `supabase/functions/sync-marketing-performance/deno.lock`
7. `supabase/functions/check-website-provider-access/deno.lock`

The exact path list, deploy-file lists, hashes, project, entrypoints and auth settings are in `PUBLICATION_MANIFEST.json`. Four tests are Git-only verification inputs, never uploaded to the workers. All evidence, failed historical results and status changes remain part of source review. No old one-time OAuth authorization helper is included.

## Bundle preparation prevents an unrelated authorization change

Read-only source exports revealed that the live reporting worker has an older `_shared/runtime.ts` service-role helper than current main. A normal blanket deployment from the checkout would carry that additional source change. This release deliberately avoids that change.

Each proposed bundle starts from that individual worker's current retrieved source export, overlays only the approved files above, and adds its verified lock. Existing `runtime.ts`, unchanged handlers/entrypoints, import maps and other dependencies remain **byte-for-byte equal to that worker's live export**. No repository runtime source was edited to manufacture this packaging profile. All three retain their existing `verify_jwt=false` and custom authentication; no secret or permission change is proposed.

There are 24 source/config/lock file occurrences across the three independent uploads: Gmail 6, reporting 9, diagnostic 9. Duplicate shared files are included in their own worker bundles; the source-change list remains seven unique paths. A missing lock in a retrieved source export is described as added to the proposed upload, not proof of what a historical server-side packager did.

Prepared request files and rollback source snapshots are retained locally outside Git at:

`/Users/moveupwithmike/.codex/visualizations/2026/11/21/01a1fed7-a958-7ff0-beee-0bcfd9a6982d/eddy-reporting-publication-review-2026-12-17/`

The `requests/*.json` files are **unexecuted deployment payloads**, not live actions. Never use a generic all-functions deploy. Source rollback exports retain the exact retrieved worker files, settings, version metadata and hashes; these are source snapshots, not a claim to possess byte-identical compiled rollback binaries. Any rollback requires restoring only the affected worker with verified lock handling, retaining valid processing receipts and controls. No database or task rollback/delete is proposed.

Before any future deployment, reread all three live versions/source hashes. If one changed since preparation, stop and reconcile/retest the bundle rather than overwrite newer live code. The connector supports explicit file uploads, so a CLI is unnecessary; a local CLI help attempt hit a telemetry-file sandbox error and was not used or installed/updated.

## Verified exact bundles

| Proposed upload | Frozen complete entrypoint | Fictional exact-bundle regression |
|---|---|---|
| Gmail | PASS | 48 PASS |
| Reporting | PASS | 39 PASS |
| Diagnostic | PASS | 30 PASS |

Counts overlap shared helper tests and are not combined into a unique-test total. These are fresh checks of the prepared upload profiles, including preserved live authorization code, not merely the checkout. Tests have no runtime network permission. No real provider or database call was made by testing. `VERIFICATION_RESULTS.json`, logs and lossless archives retain results.

Existing verified source evidence remains: 341 Edge tests, three frozen original entrypoints, checksum-tamper/missing-lock rejection, 1,550 Website tests, normal/configured strict types, Website lint/high audit gate and Webpack. No Website source/dependencies changed during packaging, so those Website checks are reused with their original dates. Three older Deno explicit-any lint findings, the image warning and moderate semver advisory remain visible; no new failure is hidden. No fresh remote CI or hosted source verification is claimed.

## Proposed release sequence — requires separate approval

1. Recheck remote main, candidate hashes and the three live source versions. Preserve exact guard/cron bytes and baseline named prospect/task/control hashes using read-only checks. Stop on unexplained drift.
2. Push only the reviewed branch and open a draft PR. Obtain the existing required GitHub checks. Merge only with explicit approval. Keep `git.deploymentEnabled=false` in both PR and resulting main; verify Vercel started no Git deployment. The guard does not block explicit Supabase worker deployments, which require separate authorization.
3. Replace only the diagnostic worker with its prepared, hash-verified file list, preserving current auth/import-map settings. Read back source/version and test unsigned rejection. An unsigned POST must return 401 before creating a DB client or calling a provider.
4. Only if separately approved, run the single Google-only diagnostic below. Its one internal audit receipt is an explicit production-write exception; publishing alone is not permission to invoke it.
5. Replace the reporting and Gmail workers one at a time using their prepared upload profiles. After each, verify source/version/auth equality and unsigned rejection before proceeding. There is no environment, migration, schedule or switch change. Existing permitted schedules can call the updated functions immediately; no new scheduler is activated.
6. Observe a naturally scheduled Gmail poll and reporting receipt through read-only queries. Do not manually scan the inbox, inject a reply, send a message or invoke the all-provider sync. Keep failed provider snapshots as failures. Preserve the seven deferrals/five production findings as OPEN and update the scoped status table with actual receipts.

If source or auth checks fail, stop before further release actions. An attempted release is not successful verification, and a new worker version alone is not evidence of provider access or message delivery.

## Exactly how the Google Ads denial will be checked read-only

**Proposed invocation only:** authenticated POST to `check-website-provider-access` with:

```json
{"providers":["google_ads"]}
```

Use the existing server-held `x-webhook-secret` (the diagnostic's existing `APOLLO_DISCOVERY_WEBHOOK_SECRET` name does not enable Apollo). Never put the secret or OAuth values in chat, evidence, a shell argument, Git or logs. Confirm the Website project and owner-selected account `685-140-9318` against secure hosted configuration evidence first. If the target cannot be confirmed, stop rather than probe an uncertain account.

This permits at most **one OAuth refresh and one Ads account query**, with no automatic retry loop. The existing query is:

```sql
SELECT customer.id, customer.currency_code, customer.time_zone FROM customer LIMIT 1
```

It does not mutate campaigns, budgets, status, billing or account access. OAuth refresh is nevertheless provider activity, so it needs explicit approval along with the diagnostic. The `ads` alias is prohibited here because it also probes Meta. `google_ads_campaigns` and all other provider names remain excluded. Existing hosted credentials and scopes are reused; no scope expansion, reauthorization or new connection occurs.

**Important write side effect:** the existing diagnostic inserts **one `agent_log` receipt** containing the sanitized result. It does not save prospects, tasks, campaign mappings, payments or provider credentials. This is read-only toward Google Ads, not a zero-write operation in the Website database. Owner approval must explicitly cover that receipt under the current production-data restrictions.

Inspect `results` for `oauth_refresh`, `ads_authorization_scope` when present, and `selected_account_read.http/passed/reason`. The wrapper can return HTTP 200 and log `outcome=completed` even when Google returned 403; neither is a provider PASS. A missing account check after failed prerequisites is not successful access.

- A recognized 403 reason (for example `service_disabled`, `access_token_scope_insufficient`, `user_permission_denied`) identifies the next specific configuration/access review. Report it and stop; no credentials, permissions, billing, budgets or campaign settings are changed automatically.
- A generic or unrecognized 403 remains unresolved. Do not dump raw Google bodies/metadata, weaken sanitization or retry repeatedly to obtain a PASS.
- An account-read PASS proves that narrow configured-account read only. It does not prove that campaign reporting, cost attribution or ROI works. Check the next already-permitted scheduled Ads snapshot for an error-free, fresh result with customer ID `6851409318`. If it still fails or its identity differs, retain Partial and report the difference; do not invoke extra provider queries without authorization.
- An empty but valid report is not positive-spend attribution evidence. An OAuth failure means the account query was not completed.

## Gmail incident is a separate owner decision

The historical incident remains open. This publication scope does not resolve it, complete its linked owner task or alter named prospect tasks. Existing prior evidence shows recovery at the next poll and ongoing healthy polling; the new retry code did not cause that historical recovery. Fresh read-only evidence must precede any separately authorized incident resolution.

## Approval scope for the owner

The concrete choices are: (A) publish/merge the reviewed source and deploy these three exact worker profiles while keeping the Website guard; (B) additionally permit the one Google-only OAuth/account-read diagnostic and its single internal audit receipt; (C) later decide the Gmail incident/linked task separately. No action has been taken for A, B or C. Approval for one choice does not imply approval for the others.

**Recommendation:** ready for scoped publication review; no current local test blocker in the prepared profiles. Live Ads access remains unverified/unfixed, and the Gmail incident remains open. Keep Stripe simulated and enrichment, outbound, social publishing, Reddit, ad writes/automatic ad monitoring off. Gameplay, game server and host dashboard remain excluded. No phase progression or autonomous operation is approved.
