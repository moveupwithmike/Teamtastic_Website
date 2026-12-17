# Google Ads campaign reporting and cost attribution — December 17, 2026

**Account access works. Fresh Google UI report views were inspected, but Eddy campaign import and actual cost attribution remain Partial. No runtime fix or publication is proposed from this review.**

## What works

The earlier separately approved account API diagnostic passed (HTTP 200, USD, America/New_York; audit 18983). Today's read-only Google Ads Campaigns view for Teamtastic customer **685-140-9318** displayed no campaign rows for **December 10–16, 2026**, or **All time, January 1, 2016–December 17, 2026**, with campaign and ad-group status filters both set to All. Original All campaigns view and Last 7 days period were restored; no view/column set was saved. No campaign, budget, billing or account setting changed.

The live read-only `get_lead_source_roi(30)` function returns successfully: 1,396 recorded visitors, 15 production-classified inquiries, five qualified leads and 168 attribution rows. This is the Website's recorded funnel, not verified Google conversions. It returns no recorded revenue or costs and ROAS null. No prospect details were exported.

Thirteen existing local report-parser tests pass freshly: currency/account validation, invalid spending rejection, genuine zero handling, empty activity versus inventory, and bounded/paginated coverage. This is parser verification, not a live positive-spend test. First run could not create Vitest's temporary config under sandbox permissions; identical local test passed with write permission. Node's module.register deprecation remains a warning.

## What is unfinished

1. **Fresh Eddy import:** at 19:33 UTC the latest saved Google snapshot was still the earlier **12:05 UTC `google_ads_search_403`**, before reactivation. This is historical failure evidence, not proof access remains broken. A browser report and successful account API read do not replace a campaign import.
2. **Actual costs:** both `campaign_ad_spend` and `eddie_campaign_costs` contain zero records; `advertising_campaign_controls` contains zero mappings. An empty ledger is not proof acquisition was free. Google's visible $0.00/day was a budget value, not verified spend. No positive-cost, cost-per-lead or actual business ROI was proved.
3. **Attribution setup:** provider snapshots are separate from the manual Website UTM cost ledger and Eddy campaign costs. The live ROI function joins normalized source, medium, campaign and landing page; it does not infer that a Google numeric campaign ID/name matches a Website UTM. No owner-selected campaign/budget or documented matching cost/UTM dimensions exist here.

## Next steps, in order

1. Read the next already-permitted scheduled Google campaign snapshot; require a newer timestamp, successful report, correct account/currency and explicit coverage. No schedule/control change is needed. Do not force the whole sync merely to refresh Google: the current handler loops Analytics, Google and Meta and saves snapshots; request-body provider selection is unsupported.
2. If immediate isolated Google verification is needed, prepare a separately reviewed Google-only campaign query and receipt plan. This review made no new signed diagnostic or API collector invocation and created no receipt. Do not reuse the previously consumed one-call account-read permission.
3. Ask the owner to identify the intended existing campaign/budget and its approved UTM campaign/landing page. Reconcile actual provider costs with dated ledger entries under a separately authorized data-entry scope, then verify matching tracked inquiries and paid revenue. No ad activation or new spending is required for historical reconciliation. If none exist, record positive attribution as untested rather than manufacture success.

## Preservation and publication

Fresh operating-control hash, Gmail incident hash and linked-task aggregate hash match the accepted baseline. Gmail incident/task remain open and unchanged. The task single-row hash differs from its aggregate serialization; the aggregate matches exactly. Two read-only SQL schema-name errors were corrected after metadata inspection; no SQL mutation occurred. Diagnostic audit max remains 18983, no extra signed diagnostic.

Deployment guard and all three cron definitions are unchanged. Stripe simulated; enrichment, outbound, social publishing, Reddit, ad writes and automatic advertising monitor remain off. Gameplay/server/host and named prospects/tasks untouched. No push, merge, deployment, schedule activation, provider configuration change or production-data write. Local documentation only; previous application-suite results remain historical.

[Structured checks](verification.json). M19 and M20 remain **Partial**. Prior dated records are retained as history and superseded by this scoped update for current reporting status.
