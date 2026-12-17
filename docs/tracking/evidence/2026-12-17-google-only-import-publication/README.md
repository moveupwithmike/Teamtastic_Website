# Published Google-only worker and verified fresh import — December 17, 2026

**Fresh Google campaign import PASS. Actual positive-cost attribution remains unverified.**

The owner authorized publishing the reviewed worker, one Google-only import and its saved-report verification. No billing, ad-write or messaging authorization is inferred.

## Publication and test evidence

Only `sync-marketing-performance` was published. Handler source matches commit `2852996`. All seven other exported runtime/config files, including the existing authorization/service helper, were preserved byte-for-byte. Existing `verify_jwt=false` retained because webhook authentication remains in the handler. Unsigned POSTs reject with HTTP 401.

The exact deployed-runtime candidate passed **31 focused isolation/collector/receipt tests**, frozen cached-only with fictional providers and no network permission. Complete entrypoint frozen no-run type-check passed. Prior local repair evidence retains **349 Edge tests, 13 parser tests and changed-file lint**. Website code and deployment guard unchanged; no Website rebuild or deployment was required.

Initial source publication was version 31. One import was executed and verified against that source. A packaging correction then included the preserved function dependency lock in version **32**, with identical non-lock runtime source. Final source/version readback and unsigned 401 passed. The connector source export omits lockfiles; the uploaded lock and frozen local check are evidence, not a claim that omitted server lock bytes were read back. **No second import or authenticated retry** occurred.

## Exact live result

One server-side Vault-authenticated Google-only request: `77535`, response HTTP 200, no timeout, result `google_ads: synced`. No secret or request header was retrieved locally.

The saved report `7d9556c6-08cb-483d-b981-414b5c4caf26` refreshed at **19:44:51.670 UTC / 2:44:51 PM Eastern**, replacing the same day's prior 12:05 UTC 403 as the current snapshot. Prior failure evidence is retained in earlier reports. The new record has:

- Error: null; account **6851409318**; seven-day lookback.
- Campaign activity: empty array; no more pages; cap 20; coverage explicitly says campaign activity, not campaign inventory.
- No currency conversion. No campaign rows means no row-level currency or positive spending to verify; account USD/New York evidence remains the earlier account diagnostic, not invented campaign metrics.

Analytics, Meta and Search Console snapshot hashes and timestamps are unchanged from the immediate pre-import baseline. Their providers were not requested by this invocation. This verifies isolation beyond a successful HTTP response.

## Status and remaining work

The Google reporting failure is resolved for this fresh import. M19/M20 remain **Partial overall**: both cost ledgers and campaign mappings still have zero records; actual positive spend, cost per lead, outcome attribution and live spending protection remain unverified. Empty activity is not proof all historical acquisition cost is zero, nor proof there are no lifetime campaigns.

Next: owner identifies the intended existing campaign/budget and its approved UTM source/medium/campaign/landing page. Reconcile actual dated costs and tracked outcomes under separately authorized data-entry scope. If no such campaign/cost exists, retain positive attribution as untested. No ad activation or new spending is needed to review existing history.

Fresh operating-control, Gmail incident and linked-task hashes exactly match their accepted baseline. Gmail incident and task remain open and unchanged. Stripe simulated; enrichment, outbound, social publishing, Reddit, ad writes and monitor off. Guard `git.deploymentEnabled=false` and all three crons unchanged. Gameplay/server/host and named prospects/tasks untouched. Seven deferrals and five production safety findings remain OPEN. No migration, permission, secret, provider-account or scheduling change.

[Structured deployment, request, saved-report and preservation evidence](verification.json). Source/status publication: [PR #70](https://github.com/moveupwithmike/Teamtastic_Website/pull/70), with final required-check results recorded there. No Website runtime deployment is authorized.
