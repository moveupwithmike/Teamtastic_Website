# Office access addition — Alan

Status: CONFIGURATION STAGED; LOCAL CHANGE VERIFIED; LIVE ACCESS AND EMAIL DELIVERY PENDING.

## Authorized scope
Add alan.glass@gmail.com to Office access; send one fresh authentication email. Preserve existing admins, all operational restrictions and deployment guard. Report before deployment.

## Findings
- Exact Auth account exists, email confirmed, admin app metadata present. Office authorization independently requires its server-side email allowlist.
- Existing production OFFICE_ALLOWED_EMAILS is sensitive, unreadable through the API. No conclusion about its membership is inferred from the missing value.
- Browser attempts did not produce reliable send confirmation. Subsequent bounded read-only audit found no Alan Office claim and no recipient delivery events in the preceding 30 minutes. No fresh email is claimed sent.

## Change
- officeAllowedEmails unions the existing fallback-selected list with OFFICE_ADDITIONAL_ALLOWED_EMAILS, normalizes and deduplicates. Existing fallback precedence remains unchanged.
- No change to authentication/session validation, sign-in sender, provider configuration, or marketing controls.
- Staged production-only sensitive OFFICE_ADDITIONAL_ALLOWED_EMAILS with the authorized address via explicit-project Vercel API. New variable ID TUTYp3mhOkZHVH4H. No overwrite/upsert.
- Original production OFFICE_ALLOWED_EMAILS ID mjO7MDQDaYoMxkpE and updatedAt 1788957195394 unchanged; preview entry unchanged. The original value was never exposed or replaced.
- CLI env-add first failed because the disposable checkout was not linked; no setting was changed by that attempt. Explicit-project API creation then succeeded.

## Verification
- Focused real allowlist/authentication tests: 27 PASS, two files. Covers existing admin lists and both fallbacks, normalization, duplicates, unknown users, valid session requirement and mocked sign-in-only delivery for Alan. No real provider calls in tests.
- Scoped ESLint: PASS.
- Normal TypeScript: PASS.
- Strict configured TypeScript: PASS.
- Production Webpack build: PASS (138 static pages; exit 0). Initial sandboxed attempt failed to resolve fonts.googleapis.com; preserved as infrastructure/network failure, then retried with network access.
- git diff --check: PASS.
- vercel.json SHA256 unchanged: d0503596a77987f2d5b0f0a2221f42ab2770f6a0126893ee05def78166f2484c. Deployment guard and cron definitions preserved.
- Read-only Vercel deployment inventory at 2026-12-22T00:33:40Z: latest production dpl_8BDj4U4kVJKU9YaxHykuqYF5LfA7 created 1797548736741, READY. No new deployment for this change.

## Publication checkpoint
No push, merge, deployment, production DB writes, role changes, prospect/task changes, enrichment, marketing, social, Reddit, ad writes, payment changes, game/server/host changes performed.
The staged addition is inactive until deployed code reads it. Live Office access and the requested fresh email remain incomplete.
Before an approved deployment, reconcile the proposed source against the actual live deployment: local main can contain other unpublished runtime changes. Do not deploy main wholesale or include the separate handoff-race candidate by implication.
After separately approved deployment: verify existing admin access, request Alan’s single Office magic link through the normal flow, verify claim/provider receipt without exposing the token, and confirm live Office authorization. Sending this sign-in email does not authorize any marketing.
