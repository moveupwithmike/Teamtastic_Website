# Historical tracking-query fix — published and verified

**PASS for the approved release and live matching. M20 remains Partial for actual cost/outcome attribution.**

Source [PR #73](https://github.com/moveupwithmike/Teamtastic_Website/pull/73) passed all three required checks and merged as `8758b639203a4d71a0e8d095384937305c97a31c`. The exact tested two-function migration was applied once to the established Website backend. Both live function bodies match the approved SQL; anonymous and ordinary authenticated execution remain denied, server execution allowed, invoker model and empty search paths preserved.

Eleven historical inquiries now match their corresponding page paths. Three split tracking-query rows collapsed: 168 report rows became 165. Visitors (1,398), inquiries (15), qualified inquiries (5), revenue and recorded cost totals were unchanged. Waste flags fell from 29 to 28 because the previously split qualified inquiry now matches. This is not evidence of positive business ROI.

The production owner page visibly displays the version-gated explanation. Its public holiday page row shows 18 visitors, 8 inquiries and 3 qualified inquiries; family-game-night shows 3 visitors, 2 inquiries and 0 qualified. No cost form was submitted.

Original historical page/UTM fields, cost ledger, operating controls and the existing Gmail incident/task match their before-release hashes. No lead backfill, cost allocation, payment, provider call or production fixture was created. Unknown/functional queries and query-bearing cost keys remain separate for review.

Production release `dpl_8BDj4U4kVJKU9YaxHykuqYF5LfA7` is READY and promoted to www.teamtastic.events. The narrow payload preserves the prior live source, previous approved cost-entry fixes, deployment guard, three cron definitions and dependencies; only the ROI explanation and its support test differ. 2,401 baseline files were hash-checked unchanged. Inactive foundation source was excluded. The exact release passed 105 focused tests; prior full checks passed 103 SQL assertions and 1,587 Website tests plus normal/strict types, lint and Webpack build.

Stripe remains simulated; enrichment, outbound/prospecting, social publishing, Reddit, ad writes and advertising monitoring remain off. Gameplay, server and host dashboard were untouched. The seven Phase 2 deferrals and five production safety findings remain OPEN.

[Structured release and preservation evidence](verification.json). [Original local tests and tested rollback](../2026-12-17-historical-query-matching/README.md). Earlier local-only evidence is retained as dated history, superseded by this authorized publication. Rollback was tested locally and was not needed live.

Documentation CI initially failed before database tests: the disposable runner could not bind port 54322 (already in use). Original failure logs are retained; this is infrastructure evidence, not a passing test. Fresh required checks must pass before merging the documentation. No application changes or weakened assertions were made.
