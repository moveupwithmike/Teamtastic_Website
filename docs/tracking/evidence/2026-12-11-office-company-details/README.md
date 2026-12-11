# Office company details — December 11, 2026

Published in owner-approved [PR #34](https://github.com/moveupwithmike/Teamtastic_Website/pull/34) and verified live. One Website runtime file changes. No database migration, worker change, provider lookup or settings change is needed.

The company lookup selected `employee_count_range`, which does not exist in the installed `companies` table. This caused the whole lookup to fail, including company name and domain. The page discarded the error and rendered dashes. The replacement query selects `employee_count`; the saved record returns CloudFit Software, cloudfitsoftware.com and 280 employees. Genuine query failures now show an alert with reload guidance while the contact, score and task remain available. Missing links/records have separate empty states; unknown employee counts stay unavailable.

Six tests reproduce the old behavior and pass after the repair, covering saved company fields, score/task preservation, failed queries without private error disclosure, no linked company, an unavailable row, and unknown/null/zero size. The full 997 Website tests/123 files, normal and strict type checks and the Webpack production build pass. Lint has zero errors and one pre-existing distribution image warning. The isolated build snapshot uses the unchanged dependency lock and no credentials.

The saved company was read from the live database without writes. Local rendering tests use those saved company values at a mocked query boundary that rejects columns outside the installed schema. The subsequent signed-in live browser check passes; see [release verification](release-verification.json). [Fix verification](verification.json).

The preceding owner-approved one-contact test is now recorded alongside the fix: [live test evidence](one-contact-test-verification.json). Apollo charged exactly 1 credit, Ashley's contact scored 60 and one review task was assigned to Michael. No outreach was generated. The contact/task remain saved as research records for review. That test also exposed this display defect; no second lookup was performed to fix it.

The production release is Ready at `www.teamtastic.events`. A fresh signed-in Chrome reload of Ashley’s saved Office page shows CloudFit Software, cloudfitsoftware.com and 280 employees; score 60, one open task and the original review timeline remain visible. Before/after restricted controls match, with one existing enrichment request, one review task and zero contact messages. No further Apollo call, schema installation, settings change or payment operation occurred. Rollback is the prior Website runtime revision; saved records need no change. [Release proof](release-verification.json).

Enrichment, outbound/prospecting, social, Reddit and ad writes remain off. Stripe stays simulated for this work. Gameplay, game server and Host dashboard are untouched.
