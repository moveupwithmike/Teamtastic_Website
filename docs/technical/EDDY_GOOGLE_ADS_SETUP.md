# Eddy Google Ads setup — November 23, 2026

## Connected reporting

- Selected Teamtastic advertiser: **685-140-9318**, USD.
- Explorer approval was owner-confirmed; the owner completed Google OAuth consent.
- The reporting-worker grant now preserves Search Console/Analytics read scopes and includes Ads. A fresh saved-grant OAuth and exact-account query passed.
- Live seven-day Google Ads reporting saved an error-free snapshot with zero campaign rows. This proves importing, not positive or historical spend/ROI.
- Analytics, Search Console and Meta also saved fresh error-free snapshots.
- The existing client secret stayed in its runtime. No secret rotation occurred. The temporary backend exchange was tested and removed after completion; its endpoint returns 404.

## Safety preparation and remaining work

The safety worker is repaired and deployed. Failed spending reads no longer become zero; provider pause confirmation and database receipts are checked. Sixty tests/types and database rollback checks passed. Live authentication and Off behavior passed. Dedicated worker/Vault authentication and a private five-minute schedule are prepared. **The schedule is inactive and the monitor stays Off.**

A fresh read of customer 6851409318 returned no non-removed campaigns. No mapping, campaign, budget or write request was created. Positive spending/pause paths used fake providers only; automatic live protection remains unverified.

Before activation:

1. Finish campaign and budget ownership/shared-budget checks, account currency/timezone validation and durable Website action receipts. Scheduler readiness gating is repaired and deployed: activation now requires a recent successful scheduled worker response, checked before confirmation and execution. The schedule itself remains inactive; no positive live automatic protection is claimed.
2. Obtain an actual owner-reviewed campaign and approved budget/caps before preparing a disabled mapping. Current inventory provides none to select.
3. Verify Website Ads write authorization; the existing Vercel refresh grant remains unchanged.
4. Complete a separately authorised provider safety test. Periodic checks and average daily budgets do not guarantee an absolute spending cap.

All advertising, Reddit and prospecting remain Off. Stripe stays simulated and Game/Host are excluded. [Safety repair proof](../tracking/evidence/2026-11-23-advertising-safety/verification.json).

Website release `dpl_8vJMPrE765w1erw3qKNyoRVbCrz3` passed 673 tests/types/lint/build and live Office verification; Edge reporting v25 tags reports with customer ID. [Latest repair proof](../tracking/evidence/2026-11-23-office-ads-controls/verification.json).

Google's retired developer token is not a prerequisite for the current Edge reporting connection. Earlier setup instructions/evidence are superseded by the current result: [live reporting proof](../tracking/evidence/2026-11-23-google-ads-setup/reporting-connected.json).

Latest Website release: `dpl_E7BdLuB4FW2k73yySER848wWhBJi` passed 683 tests/91 files, types, lint and production build. [Scheduler gate proof](../tracking/evidence/2026-11-23-advertising-scheduler/verification.json).
