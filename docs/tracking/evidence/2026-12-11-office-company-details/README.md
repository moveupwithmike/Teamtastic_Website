# Office company details — December 11, 2026

Fixed and tested locally; not published. One Website runtime file changes. No database migration, worker change, provider lookup or settings change is needed.

The company lookup selected `employee_count_range`, which does not exist in the installed `companies` table. This caused the whole lookup to fail, including company name and domain. The page discarded the error and rendered dashes. The replacement query selects `employee_count`; the saved record returns CloudFit Software, cloudfitsoftware.com and280 employees. Genuine query failures now show an alert with reload guidance while the contact, score and task remain available. Missing links/records have separate empty states; unknown employee counts stay unavailable.

Six tests reproduce the old behavior and pass after the repair, covering saved company fields, score/task preservation, failed queries without private error disclosure, no linked company, an unavailable row, and unknown/null/zero size. The full997 Website tests/123 files, normal and strict type checks and the Webpack production build pass. Lint has zero errors and one pre-existing distribution image warning. The isolated build snapshot uses the unchanged dependency lock and no credentials.

The saved company was read from the live database without writes. Local rendering tests use those saved company values at a mocked query boundary that rejects columns outside the installed schema. This is not yet a corrected live browser check. [Fix verification](verification.json).

The preceding owner-approved one-contact test is now recorded alongside the fix: [live test evidence](one-contact-test-verification.json). Apollo charged exactly1 credit, Ashley's contact scored60 and one review task was assigned to Michael. No outreach was generated. The contact/task remain saved as research records for review. That test also exposed this display defect; no second lookup was performed to fix it.

After owner publication approval, publish the Website page and verify Ashley's existing Office page shows the company name, domain and280 employees, with score60 and the existing review task still visible. Confirm operating switches remain off and no extra enrichment request/message appears. No schema installation, provider call or payment operation is part of that release. Rollback is the prior Website runtime revision; saved records need no change.

Enrichment, outbound/prospecting, social, Reddit and ad writes remain off. Stripe stays simulated for this work. Gameplay, game server and Host dashboard are untouched.
