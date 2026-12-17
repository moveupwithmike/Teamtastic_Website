# Campaign/budget and actual cost attribution — read-only review

**Google reporting works for the verified fresh import. Actual attribution remains Partial. One concrete Website reporting issue is now confirmed and remains OPEN.**

## Account, campaigns and budgets

Read-only Chrome inspection confirmed selected account **Teamtastic 685-140-9318**. The current Campaigns view (December 10–16; enabled/paused statuses) displays zero rows. The separate **Tools → Budgets and bidding → Shared budgets** table is empty. No budget was created or edited. A shared-budget table does not enumerate individual campaign budgets. No campaign/budget ID, daily amount or sharing/reference-count layout could be verified from these empty views. Earlier all-status/all-time empty-view evidence remains dated; no claim of zero lifetime campaigns/spend follows.

The fresh saved Google activity report still has no error, matches customer 6851409318 and was saved at 19:44:51 UTC. It contains no campaign activity rows for its seven-day window. No extra signed inventory diagnostic, audit receipt, import, OAuth connection, scheduler call or worker invocation was made during this review.

The live Website database has **zero advertising campaign-control/mapping rows**, **zero Website manual cost records**, and **zero Eddy campaign-cost records**. The 30-day Website ROI function returns 1,396 tracked visitors, 15 production-classified inquiries, five qualified leads, no recorded revenue/costs and ROAS null. It has no Google or paid-attribution rows. These totals are recorded Website activity, not independently verified Google conversions or proof acquisition was free.

## Confirmed issue: default landing page does not match leads

The Website cost form defaults Landing page to `all`; the save action preserves that literal value. The live ROI function joins costs, visits and leads on **normalized source + medium + campaign + exact landing page**. It does not interpret `all` as a wildcard or roll-up.

A read-only fictional SQL check verified that `google / paid / fictional-review / all` and a tracked visit to `/game-show` have matching normalized campaign dimensions (including cpc → paid), but **do not join** on the page. Replacing only the fictional cost page with `/game-show` joins successfully. No row was inserted, changed or rolled back; this was SELECT/VALUES only.

**Impact:** a saved default can place spending in a separate row from the matching leads, leaving that campaign/page's cost per lead or ROAS unlinked. Severity Medium for reporting accuracy. No actual affected saved cost was observed because the ledgers are empty. This is not a Google access, budget or billing defect.

**Recommended first fix, requiring implementation authorization:** replace the misleading default with an explicit exact-page selection/validation and explain how matching works. If campaign-wide multi-page costs are needed, define a deliberate roll-up/allocation rule for separate review. Never duplicate the full cost onto every page. No code or database repair was undertaken in this read-only assignment.

## Missing items, in practical order

| Item | What is missing / next evidence |
|---|---|
| Cost-to-page match | Resolve the confirmed `all` default issue before entering costs, or explicitly use the verified exact tracked page under separately approved data-entry scope. |
| Intended advertising campaign | Owner identifies the existing campaign and account, or confirms none exists. Capture campaign ID/name and objective; do not create/activate one to make this assessment pass. |
| Budget layout | For future control readiness: budget ID, individual/shared status, daily amount, currency/time zone and sharing/reference count. A planned budget is not actual spend and is not a prerequisite for reconciling an existing historical invoice/export. |
| Tracking map | Verify actual ad destination and UTM source/medium/campaign plus exact landing path. Eddy currently matches first-party UTM data; a numeric Google campaign ID/name is not automatically its UTM value. The reviewed funnel collector reads URL UTMs and current path; a Google click ID alone is not a verified campaign-to-ledger map. |
| Actual dated cost | Approved historical provider cost/export for the same reporting dates and currency, with reference and non-overlapping ledger entries. Do not enter budget caps or fictional totals as actual cost. Provider snapshots do not automatically populate either manual cost ledger. |
| Actual outcomes | Matching tracked inquiries and reconciled collected revenue, respecting each report's attribution rules. Eddy campaign reporting uses tracked `eddie_<campaign UUID>` inquiries, excludes fictional records, and counts live matched net USD payments after recorded refunds; approved contacts and sandbox payments are not live revenue. Website lead-source ROI separately uses reconciled deal payments. |
| End-to-end proof | Compare provider cost, ledger sum, matching campaign/page rows, inquiries and eligible revenue. Missing actual data remains unverified; arithmetic tests alone do not prove business return. |

No new spending, campaign activation, outreach or real Stripe transaction is needed to fix matching or review existing history. If no paid campaign/history exists, record that owner-confirmed state and defer actual positive-cost attribution while using fictional isolated tests for mechanics.

## Preservation and status

Control, Gmail incident and linked-task hashes match their accepted baseline. Guard and all three cron definitions are unchanged. Enrichment, outbound, social, Reddit, ad writes and automatic monitor remain off; Stripe simulated. Gameplay, game server, host dashboard and named prospects/tasks untouched. Seven deferrals and five production safety findings remain OPEN.

M19/M20 stay **Partial**, with the verified Google import separated from the newly documented cost-matching issue and missing actual data. Documentation-only local update; no publication or production-data mutation. Full application tests were not rerun for a read-only review; focused proof is the source/live-function inspection and normalized SELECT-only reproduction. [Structured evidence](verification.json).
