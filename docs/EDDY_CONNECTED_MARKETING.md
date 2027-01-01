# Connected marketing · Local Phase 4A and 4B

The read-only Office page at /office/connected-marketing is independent of the sales and retention pilots. Both EDDY_MARKETING_ENABLED set to exactly true and EDDY_MARKETING_OWNER_ID set to the authenticated non-anonymous Office user ID are required. Leave both unset. The navigation and loader each enforce access. The chat widget and question listener are hidden here. No refresh, generation, account connection, approval, publishing, scheduling, outreach or counter update is part of this page.

## Inventory

Group saved versions by channel, target path and case-insensitive final copy with whitespace collapsed. Preserve each version and its date, revision and campaign. A seasonal warning calls for manual review outside September through December or after a year change. Every proposed draft key is derived from the item, revision, destination, channel, campaign and exact text. The key is a preview only. No stored link is modified. A later publishing workflow would need to save a unique post version and bind its actual final copy to an approval before delivery.

## Attribution

The proposed service-only reader uses one stable invoker snapshot. The server rejects a stale response, malformed counts, missing rows or more than 250 records. The inventory covers all saved records. Outcomes cover the most recent 28 complete UTC days. A saved publication must precede the end of the window, have a valid publication timestamp, an unambiguous source, campaign and content combination and an exact Teamtastic URL in the final caption or fallback body. URL order and whitespace boundaries are deliberately strict. Confirmation of external platform delivery is outside this report.

- First-party browser events match all four UTM fields and cannot predate publication. Landing, engagement and attempts count distinct session identifiers per item across the window. These identifiers can persist between visits. Captures count distinct submission IDs. Consent or missing tags can reduce observed coverage.
- Lead counts come independently from eddy_sales_leads using stored first-touch tags. A score of 60 or more is an indicator only. Verify that matched plus unattributed inquiries reconcile with the sales view. Calls require an exact lead and prospect on a confirmed or completed booking. A call is not a paid event.
- Only verified USD receipts linked directly to a lead or submission and matching prospect are included. Lead and receipt must both be in the window. Exclude ambiguous links, cancelled deals and any refund evidence, including unresolved cases. Multiple receipts can count toward one paid deal. Amounts represent verified payments under these rules, not net accounting revenue.
- Snapshot coverage is descriptive. Direct metrics are computed independently of both legacy counter writers. Missing snapshots, no eligible publications, a measured zero and an unavailable query are different states. An unattributed inquiry does not prove a campaign failed.

## Verification and rollback

Run npm test, npm run test:edge, npm run typecheck, npm run typecheck:strict, npm run lint and npm run build. Run bash scripts/test-eddy-connected-marketing.sh with a local postgres:17-alpine image. The script extracts only the report SELECT into a disposable network-isolated database with fictional fixtures. It does not install the proposed function.

The migration file is pending separate approval. Before any release, verify function grants and underlying table permissions on staging, measure execution time, and test both owner and non-owner navigation with the flag off and on. Keep the existing planner and measurement jobs unchanged. Removing the feature flag hides the route and skips its report read without changing any stored record.
