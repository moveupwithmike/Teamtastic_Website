# Landing-page cost matching — tested local fix, publication review

**PASS for the local repair. Not pushed, merged, deployed or live-verified. M20 remains Partial overall.**

## What changed and why

The cost form previously defaulted the page to `all`, while the live ROI function joins costs and outcomes on the exact page. The form now requires an **Exact landing-page path**, without an invented default, and suggests deduplicated valid paths from available campaign rows. Guidance explains capitalization/trailing slash, page-specific scope and the need for a reviewed allocation before entering campaign-wide costs.

The server validates the raw submitted path independently of the browser. It rejects missing/all/wildcard values, full/protocol-relative URLs, queries/fragments, whitespace/backslashes, paths requiring URL normalization and overlong values. Valid encoded pathnames, root, capitalization and trailing slash are retained exactly; no path is silently truncated or guessed. Unknown/unavailable report pages do not become fabricated choices; manual exact-path entry remains available when report suggestions are unavailable.

The existing normalized source/medium/campaign and **date + source + medium + campaign + page** upsert key are unchanged. Saving the same entry replaces its amount. Different pages remain separate; existing legacy rows are not rewritten. An invalid page returns a specific owner-facing error before constructing the database client or writing an audit/cost record. Existing Office authorization still runs first.

No wildcard allocation, database migration, function/policy change, historical backfill, cost import, provider or scheduling change is included. This fixes future Website cost entry against the existing exact-page contract. It does not invent historical costs, assign an unknown campaign or establish real business ROI.

## Exact source scope

Runtime files:

- `src/app/office/(private)/roi/page.js` — explicit required path, report suggestions, guidance and specific error.
- `src/lib/server/office/growth-actions.js` — server validation before save.
- `src/lib/server/office/campaign-cost-page.js` — shared exact-path validator.

Tests:

- `src/lib/server/office/campaign-cost-page.test.js` — accepted/blocked paths, normalization-preserving payload, auth, failed save, duplicate-safe replacement, separate page costs and unchanged legacy rows.
- `src/app/office/(private)/page.test.jsx` — rendered field, suggestions, error and replacement wording; existing Office regressions preserved.

Installed Next.js use-server and forms documentation was read before editing. Authentication remains in the server action, rather than relying on the rendered form.

## Verification

| Check | Fresh result |
|---|---|
| Focused validator/action and Office regression | 104 PASS, three files |
| Full Website regression | 1,586 PASS, 143 files (36 new cases) |
| Normal and configured strict types | Both PASS |
| Website lint | PASS; zero errors, one existing unrelated image warning |
| Supported Webpack production build | PASS |
| Normalized two-page SQL matching, fictional VALUES only | PASS; USD 125 + 25 remains 150 once |
| Source/guard/function/control integrity | PASS |

Server tests demonstrate bypassed browser validation cannot save `all`, URLs or unknown formats. Duplicate tests verify the existing full upsert conflict key, replacement of USD 100 with USD 125, and a separate USD 25 page entry, without altering a legacy fixture. These are fictional in-memory action/database doubles, not a live cost write.

The SELECT-only SQL check uses current normalization and unchanged live matching expressions. `/game-show` matches USD 125 with five fictional leads (CPL 25); `/pricing` matches USD 25 with two fictional leads (CPL 12.50). Total remains USD 150 without repetition. Fictional revenue/ROAS values demonstrate arithmetic only. No production row, task, approval, communication, receipt or cost record was created. This is not a live saved-transaction or actual campaign-return test.

Live readback still has zero cost records and zero legacy `all` rows; the live ROI function hash remains `23dd5e0dfaba81314718515b1a81b526`. No data cleanup or migration is required. Unchanged workers/database code did not need fresh Edge/database suites; their earlier results remain dated. Node module.register/localStorage warnings remain visible in original logs.

## Publication and remaining limits

Ready for owner publication review of these five source/test files and associated status/evidence. The Website deployment guard and all three cron definitions must stay unchanged; no publication or activation is authorized by this local PASS.

After an approved Website release, verify rendered guidance and rejected invalid-path submissions without saving a fictional production cost. A successful real cost save needs separately authorized actual cost data or an explicitly approved isolated QA setup; do not temporarily pollute the global production cost ledger. Actual cost attribution additionally needs an intended existing campaign/account, verified UTM/exact page mapping, approved dated costs and eligible outcomes. Multi-page allocation remains a separate business/design decision.

The current live Website still has the old default until approved publication, so ROI-LANDING-ALL is **fixed/tested locally, pending live release**. Overall M19/M20 remain Partial; fresh Google import evidence remains valid and unaffected.

Control, Gmail incident and linked-task hashes match the accepted baseline before/after verification. Guard, crons, dependencies, workers and SQL unchanged. Stripe simulated; enrichment/outbound/social/Reddit/ad writes/monitor off. Gameplay, game server, host dashboard and named records/tasks untouched. Seven deferrals and five production safety findings remain OPEN. No provider connection, production write, push, merge, deployment or fixture cleanup occurred.

[Structured evidence](verification.json). Readable logs have trailing whitespace normalized; `.original.gz` files preserve exact bytes. Stop for human publication review.
