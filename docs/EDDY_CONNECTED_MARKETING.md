# Connected marketing · Phases 4A through 4D

The read-only Office page at /office/connected-marketing is independent of the sales and retention pilots. Both EDDY_MARKETING_ENABLED set to exactly true and EDDY_MARKETING_OWNER_ID set to the authenticated non-anonymous Office user ID are required. Leave both unset. The navigation and loader each enforce access. The chat widget and question listener are hidden here. No refresh, generation, account connection, approval, publishing, scheduling, outreach or counter update is part of this page.

## Inventory

Group saved versions by channel, target path and case-insensitive final copy with whitespace collapsed. Preserve each version and its date, revision and campaign. A seasonal warning calls for manual review outside September through December or after a year change. Every proposed draft key is derived from the item, revision, destination, channel, campaign and exact text. The key is a preview only. No stored link is modified. A later publishing workflow would need to save a unique post version and bind its actual final copy to an approval before delivery.

## Attribution

The proposed service-only reader uses one stable invoker snapshot. The server rejects a stale response, malformed counts, missing rows or more than 250 records. The inventory covers all saved records. Outcomes cover the most recent 28 complete UTC days. A saved publication must precede the end of the window, have a valid publication timestamp, an unambiguous source, campaign and content combination and an exact Teamtastic URL in the final caption or fallback body. URL order and whitespace boundaries are deliberately strict. Confirmation of external platform delivery is outside this report.

- First-party browser events match all four UTM fields and cannot predate publication. Landing, engagement and attempts count distinct session identifiers per item across the window. These identifiers can persist between visits. Captures count distinct submission IDs. Consent or missing tags can reduce observed coverage.
- Lead counts come independently from eddy_sales_leads using stored first-touch tags. A score of 60 or more is an indicator only. Verify that matched plus unattributed inquiries reconcile with the sales view. Calls require an exact lead and prospect on a confirmed or completed booking. A call is not a paid event.
- Only verified USD receipts linked directly to a lead or submission and matching prospect are included. Lead and receipt must both be in the window. Exclude ambiguous links, cancelled deals and any refund evidence, including unresolved cases. Multiple receipts can count toward one paid deal. Amounts represent verified payments under these rules, not net accounting revenue.
- Snapshot coverage is descriptive. Direct metrics are computed independently of both legacy counter writers. Missing snapshots, no eligible publications, a measured zero and an unavailable query are different states. An unattributed inquiry does not prove a campaign failed.

## Article previews · Phase 4C

The server also requires EDDY_MARKETING_ARTICLES_ENABLED to equal true and the signed-in owner to match EDDY_SEO_OWNER_EMAIL. Leave it off. Review up to five recent final article approvals, with the latest per path taking precedence. A proposed topic can have separately approved final copy. A rejected topic, an unapproved draft or a different approver cannot qualify.

Only paths listed in the public application sitemap under /blog/ can be checked. The same bounded anonymous page reader used by the SEO monitor checks the Teamtastic origin without following redirects. A successful response must pass canonical, indexability and page checks, and the heading, description and complete normalized article text must agree with the approved copy. A single data-eddy-copy wrapper may isolate the article body from navigation and bylines. Complex formatting or differences in punctuation may hold a published article for manual review. No article is published or changed here.

LinkedIn, newsletter and partner previews use separate tracked URLs tied to the approved revision and channel. Local edits only change browser state and disappear on reload. A future publishing workflow must issue a final post version key and require fresh approval of the exact edited copy, destination, media and tracked link. This screen has no save, provider posting or approval action.

## Page conversion review · Phase 4D

EDDY_MARKETING_CONVERSION_ENABLED must equal true in addition to the marketing owner gate. Leave it off. A separate proposed service-only function reads the latest complete Search Console snapshot and looks for the preceding non-overlapping 28 days for the same property. Use Pacific calendar boundaries including daylight saving changes. A failed, stale, truncated or inconsistent current report shows unavailable. Missing comparison data has no zero substitute. Public sitemap paths alone are shown.

Per-page session identifiers are counted once per period. Button use covers pricing, deposit and booking buttons after a page view. Form completions require a capture at or after an attempt on the same page and identifier. The session identifier can persist across visits. Missing consent and cross-page actions can affect coverage. Verified inquiries use the first entry page across sources. Appointments and payments require direct lead and prospect links within the same period. Exclude refund evidence and cancelled records. These are counts of inquiries with outcomes, not unique people or attributed organic revenue.

Initial review rules flag fewer than 1% clicks after 100 impressions, no inquiries or fewer than 2% tracked button use after 50 sessions, and under 70% completion after 10 attempts. They are review prompts, not external benchmarks. A person must approve any proposed change separately. The reader never runs the generator, refreshes analytics, starts experiments or changes a page.

## Verification and rollback

Run npm test, npm run test:edge, npm run typecheck, npm run typecheck:strict, npm run lint and npm run build. Run bash scripts/test-eddy-connected-marketing.sh with a local postgres:17-alpine image. The script extracts the two report SELECT statements into a disposable network-isolated database with fictional fixtures. It does not install the proposed functions.

Both migration files are pending separate approval. Before any release, verify function grants and underlying table permissions on staging, measure execution time, and test owner and non-owner navigation with the flags off and on. Keep the existing planner and measurement jobs unchanged. Removing an optional panel flag hides that panel and skips its reads. Removing the overall marketing flag hides the entire route without changing stored records.
