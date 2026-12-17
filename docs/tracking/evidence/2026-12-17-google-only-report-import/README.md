# Google-only reporting import repair — local publication review

**Local repair PASS; fresh live Google import and actual cost attribution remain unverified. Nothing published.**

## Confirmed gap and repair

At 19:39 UTC on December 17, Eddy's latest Google snapshot was still the pre-reactivation 12:05 UTC 403. The existing daily reporting job is active at 12:05 UTC (7:05 AM Eastern); its next expected run is December 18 if unchanged. Cron success records the request enqueue, not successful Google retrieval. No schedule was changed or manually triggered.

The deployed handler ignores provider-selection bodies and invokes Analytics, Google Ads and Meta. It cannot safely satisfy a Google-only manual recovery check. The local change adds exactly one optional request: `{"providers":["google_ads"]}`. It selects one Google adapter and saves only its report/error receipt. Empty bodies and `{}` keep existing scheduled behavior; Search Console remains dedicated. This is scope narrowing, not provider activation or new operational authority.

Authorization runs first. Existing master/reporting controls remain required. Malformed, misspelled, expanded, duplicate or oversized requests fail closed before database/provider access. The request is bounded to 1,024 bytes. Missing/duplicate Google adapters also fail closed. No auth helper, lockfile, scheduler, secret, frontend, database function or policy changed.

## Verification

- **349 Edge tests across 35 files PASS**, using frozen cached dependencies, fictional databases/provider doubles and no network permission.
- Eight new cases cover Google isolation, existing schedule compatibility, invalid requests, auth denial, reporting Off, unavailable adapters, provider failure, and the complete mocked Google-search → parsed costs → saved receipt path.
- Fictional 12,500,000 cost micros becomes exactly USD 12.50. Account/currency/window/bounded coverage are preserved. No conversions-to-revenue/ROAS inference and no manual cost-ledger, protected record or task access.
- **13 cost-parser tests PASS**; missing/invalid spending is not converted into zero.
- Changed handler/test lint PASS; complete worker entrypoint frozen cached-only no-run type-check PASS.
- Initial lint found 13 require-await issues in the new test doubles. These were corrected with explicit promises; assertions/rules were not weakened. The full Edge suite passed again afterward. Node's existing module.register deprecation warning remains.
- Full Website tests/types/build were not rerun: no Website source, dependencies, frontend config or guard changed. Prior Website results remain dated, not fresh evidence for this repair.

## What remains partial

Both cost ledgers and campaign controls/mappings remain empty in the read-only live check. A tested fictional USD 12.50 report is not proof of actual Google spend or business ROI. A successful empty Google import would prove current report access only, not positive-cost attribution.

Next verification can follow either path: inspect the next existing scheduled import without publication, or separately approve publishing this one worker change followed by one Google-only import. Do not invoke the currently deployed worker with the new body before publication: it will still read all providers. Do not repurpose the consumed account-diagnostic approval. Any manual import saves the normal Google snapshot/error receipt and therefore needs an explicitly approved live verification scope under current restrictions.

After reporting succeeds, identify an owner-selected existing campaign/budget and approved UTM source/medium/campaign/landing page. Reconcile actual dated costs under separately authorized data-entry scope before validating cost per lead and return. No historical cost, campaign mapping, paid enrichment or ad spending was invented or entered.

## Exact publication review

Only runtime file changed: `supabase/functions/sync-marketing-performance/handler.ts`. New local test: `supabase/tests/marketing-google-only-sync-test.ts`. Remaining changes are documentation/evidence. A future worker bundle must preserve the previously verified deployed runtime/auth profile; do not replace its deployed helper with a newer unrelated Git version. No Website deployment or database migration is needed for this repair. Review current deployed source before packaging.

Future manual verification, if approved: one Google-only request; compare returned Google result with a newer saved snapshot (account 6851409318, correct window/currency/coverage), require real save receipt, verify no other provider refresh attributable to the request, then compare operating controls and Gmail incident/task hashes. Any failure remains failure; never replace with invented metrics. No extra diagnostic, retry, worker publication or live API call was performed here.

Fresh control/incident/task hashes match their accepted baseline. Guard and crons unchanged; Stripe simulated; enrichment, outbound, social, Reddit, ad writes and monitor off. Gameplay/server/host and named prospects/tasks untouched. Seven Phase 2 deferrals and five production safety findings stay OPEN.

[Structured evidence](verification.json). Local source ready for review; M19/M20 remain **Partial**. Stop before publishing.
