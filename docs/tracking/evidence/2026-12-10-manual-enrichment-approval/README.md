# Controlled one-contact enrichment — December 10, 2026

Published in owner-approved [PR #32](https://github.com/moveupwithmike/Teamtastic_Website/pull/32), merge `d3989eb`. The Website is live, the six new database RPCs are installed and worker version1 matches the tested bundle. Manual enrichment remains off and its credit-rate fields are unset. No Apollo lookup, paid credit, email, social publication, ad write or payment operation occurred. [Live release evidence](release-verification.json).

## What the proposed flow does

1. Choose an unchanged candidate from a completed, owner-approved US Apollo search. Discovery approval does not authorize enrichment.
2. Verify a current one-credit rate and explicitly approve one credit for one person and a stated business purpose. The first confirmation saves an approval only; it expires after 15 minutes.
3. Separately confirm running that approval. A disabled manual setting, changed candidate/quote, expired approval or existing reservation for the Eastern calendar day blocks dispatch.
4. The authenticated worker claims the request atomically before calling Apollo once. Personal email, phone and waterfall options are explicitly off. Redirects and automatic retries are disabled.
5. Save a sanitized response before processing it. Timeout or uncertain delivery is held for review. A saved response can be finalized again without another lookup.
6. Only eligible verified work contacts become research records. Suppressed contacts and protected existing production contacts are blocked. Company/domain, size, location and role checks apply.
7. Score the research contact, save score history and create one internal owner-review task. No campaign, lead outreach or sending is activated. Replays do not duplicate the result.

The credit ceiling is a local reservation based on a freshly verified standard rate, not a provider-enforced billing guarantee. Actual credits stay unknown until checked against Apollo. The feature defaults off and its quote fields default unset.

## Verification

- 991 Website tests across 122 files; 327 Edge tests; all pass.
- 46 proposed-database checks pass inside a deliberately rolled-back subtransaction, including allowed/denied access, approvals, reservations, replay, paused-policy reporting, matching, suppression, scoring and review-task creation.
- Normal and strict type checks and the Webpack production build pass. Final runtime sources match the built snapshot. Full lint has zero errors and one existing image warning outside this change.
- Before installation, independent readback confirmed the proposed schema was fully rolled back with zero dispatch/fixture records. After approved installation, final readback confirms zero manual requests, zero new action receipts, zero pending worker calls and unchanged original controls.
- Database configuration fingerprint is unchanged. Supabase documents that pg_net dispatch starts after commit; test dispatch rows rolled back before commit, so no provider request was sent.
- Missing optional schema does not break ordinary Office questions. If approval succeeds but history recording fails, the owner sees a saved-action warning rather than an invitation to repeat a potentially paid request.

[Machine-readable results](verification.json). Test sources: `src/lib/server/office/eddie-enrichment.test.js`, the coordinator/chat error tests, `supabase/tests/manual-apollo-enrichment-test.ts` and `supabase/tests/manual-apollo-enrichment.sql`.

## Release and remaining checks

The published package contains the Website assistant integration, one new service-authenticated Edge worker, and migration `20261210230055_controlled_manual_apollo_enrichment.sql` (six new backend-only RPCs and their table/policy fields). Existing automated enrichment and production payment functions are unchanged.

Publication verification is complete: main CI, default hosted Turbopack build, five public GET/access checks, signed-in Office policy/blocked-preview checks, six installed-RPC guard checks, deployed-file equality and unsigned401/authenticated409 worker rejection pass. Final readback shows zero manual requests/action receipts/pending dispatches and unchanged original configuration. Existing security finding counts are unchanged; no new-object finding appeared. Local migration filename was reconciled with the MCP-assigned installed version without changing SQL bytes. Keep the manual flag off and rate unset.

A paid beta run is a separate step requiring a permitted candidate, current account credit-price check, a specific one-credit authorization and review of the actual resulting record/score/task and billing. This package does not certify the live paid journey. There is no approval renewal/reset UI; a unique candidate approval intentionally prevents a second billable attempt for that candidate.

Rollback: before installation, capture the existing receipt constraint definition and exact deployment revisions. If needed, turn the new manual flag off, stop the new worker and restore the Website revision. Preserve request/receipt history, especially uncertain provider attempts. Do not drop the new schema or erase reservations while a provider attempt may exist. If installation must be reversed before any request, remove only the six named new RPCs, new table and three new config fields and restore the captured receipt constraint. Existing worker, secrets, production functions and all unrelated schema remain untouched.

Sources: [Apollo bulk enrichment options and credits](https://docs.apollo.io/reference/bulk-people-enrichment), [Supabase pg_net transaction dispatch](https://supabase.com/docs/guides/database/extensions/pg_net).
