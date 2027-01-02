# Eddy beta review packages, Phases 2D–5

These are local review checkpoints against main at `fd6b2e6`. No release is authorized by these notes. Keep the Morning Sales Brief and Retention owner pilots read-only, outreach off, and the game website frozen. No customer data belongs in a rehearsal.

## Before each package

- Compare the proposed files with a verified copy of the currently deployed website. Preserve its dependency files, email webhook, unrelated work and runtime settings. Review every shared route, navigation component and server helper in package order. A tree on main alone does not prove the deployed baseline.
- Record the preceding build identifier and configuration names without secrets. Rehearse in an isolated environment using fictional records, blocked external delivery and no provider calls. Run the full test suite, lint, both TypeScript checks and production-mode local build on the assembled tree. Check authenticated owner, other Office account, anonymous and signed-out access. Confirm that disabled readers issue no privileged calls.
- The database identifiers below refer to proposed, separately controlled work. Check the shared migration ledger and exact dependency order first. Verify grants, private schema isolation, denial for browser roles, service access, counts, empty states, errors and timeouts in a separately authorized staging exercise. Stop on a mismatch. Keep all new settings disabled pending separate approval.

## Independent acceptance and withdrawal

| Package | Evidence required before review | If evidence changes or fails |
|---|---|---|
| [2D previews](EDDY_RETENTION_PREVIEW.md) · #102 and the preview portion of #118 · 20270101135105 | Check body size limits including chunked input. Only the verified pilot owner can request preview text. Recheck the exact person, purpose, conversation and current permission on each click. Test revoked permission with the same handle and an Eastern planning window ending during a read. The empty evidence table must produce no approved preview. | Hide previews with `EDDY_RETENTION_PREVIEW_ENABLED` and invalidate the dedicated preview key through the approved process. Keep existing calendars and owner gates intact. |
| [3 research](EDDY_PROSPECT_RESEARCH.md) · #103–105 and research portion of #118 · 20270101141614 | Use only specifically approved saved searches. Reconcile all rows including held records. Keep prior-provider contacts, Previous Inquiries, suppressed people and ambiguous company matches out of dated research. Reject repeated candidate identities and events that expired while loading. | Withdraw brief cards first, then priorities, then research using `EDDY_PROSPECT_BRIEF_ENABLED`, `EDDY_PROSPECT_PRIORITIES_ENABLED` and `EDDY_PROSPECT_RESEARCH_ENABLED`. Remove the new search allowlist. Preserve the sales pilot. |
| [4 marketing](EDDY_CONNECTED_MARKETING.md) · #106–107 · 20270101145730 and 20270101151000 | Reconcile the previous 28 complete UTC days. Matched plus unattributed inquiries must equal verified inquiries. Reject credit without supporting leads or receipts. Distinguish absent tracking from measured zero. Test article previews and conversion overlays separately. No publishing, paid changes or Keyword Planner traffic. | Withdraw `EDDY_MARKETING_ARTICLES_ENABLED`, `EDDY_MARKETING_CONVERSION_ENABLED` and `EDDY_MARKETING_ENABLED`. Preserve existing reporting, weekly drafts and SEO settings. |
| [5A–B closing](EDDY_CLOSING_REVIEW.md) · #108 · 20270101152900 | Check open replies, duplicate payments, refunds, delivery uncertainty, event identity, UTC expiry, host capacity and changing holds. No reminder copy on conflicting evidence. Recheck freshness after optional agreement reads. | Withdraw previews and dashboard using `EDDY_CLOSING_PREVIEWS_ENABLED` and `EDDY_CLOSING_ENABLED`. Keep owner identity configuration if any guarded quotes exist. |
| [5C–D approval and checkout](EDDY_CLOSING_REVIEW.md) · #109 together with #119 · separate behavior review | Evaluate changes to existing sales replies, deposit requests and checkout even with new switches disabled. Test full and partial amounts, failed and repeated sessions, blocked legacy drafts, changed recipient, revoked approval, hold expiry between reads and stale agreement revisions. Use only fake delivery and payment adapters. | Withdraw `EDDY_CLOSING_AGREEMENTS_ENABLED` and new guarded quote creation under a reviewed hold. Turning off `EDDY_CLOSING_GUARDS_ENABLED` alone cannot revert all behavior. Preserve validation for every marked quote. Reconcile pending sends and provider sessions before considering any version change. Never strip markers or replay receipts. |

If a package cannot be safely hidden, stop the release and identify the last compatible reviewed build. Preserve history and independent safeguards. Verify the affected reader is inaccessible, unaffected pilots are still read-only and no outbound work was queued. Any live deployment, migration, configuration change or provider-side reconciliation requires its own authorization.

## Repeating the local checks

Use the project dependencies in an isolated checkout with no credentials and external networking blocked. The focused suite uses fictional fixtures and provider mocks.

```sh
npm test -- retention-preview prospect-research connected-marketing closing marketing-recommendations sales-response proposal-checkout conversion-review morning-sales-brief
```

The regression cases cover the application response to returned evidence. They cannot prove the hosted data source is accurate, the provider has revoked an issued payment link, or a real person has consented to contact.
