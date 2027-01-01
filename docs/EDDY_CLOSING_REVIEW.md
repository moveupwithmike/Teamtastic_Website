# Proposals and closing · Phases 5A and 5B

The private Office page at `/office/closing` shows one card per eligible deal. It has no forms, chat, edits, approval action, external AI request, quote creation, checkout, scheduling, send or background job. The Morning Sales Brief and Retention gates remain independent.

## Access and data

All controls default off. The server requires Office login, a non-anonymous session, `EDDY_CLOSING_ENABLED=true` and an exact `EDDY_CLOSING_OWNER_ID` match. A separate `EDDY_CLOSING_PREVIEWS_ENABLED=true` and `EDDY_CLOSING_PREVIEW_TEMPLATE=teamtastic-review-v1` control internal example copy. This template identifier does not represent customer-facing approval. Keep both gates off pending owner review. No public environment variables are needed.

The proposed migration defines a service-role-only read function and a narrow private overlap predicate. The latter returns only a boolean. The reporting views and signal eligibility exclude QA, suppressed records and Previous Inquiries. Exact email, full name or company matches against prior-provider contacts are conservatively excluded, which can also withhold a legitimate unrelated namesake. This does not change any source classification.

The server checks the snapshot age, expected count, identity, payment and proposal evidence before passing display fields to the page. The dashboard reports unavailable if the snapshot is incomplete, over 60 seconds old at read time, over 200 eligible deals, or contains malformed data. It displays up to five earlier quotes per deal. Refresh to obtain a new snapshot. A missing or stale Gmail sync blocks decision previews. A recent inbound message for a prospect blocks previews even when multiple deals share the prospect.

## Interpretation

- Resolve failed or uncertain delivery, payment conflicts, refunds and new replies before considering a reminder. A checkout alone cannot count as payment. Verified sales payment projections deduplicate gateway transactions. Additional unresolved payment rows require review.
- Use the latest proposal for the exact deal and prospect. An older quote edited later, overlapping current quotes or a competing payment request requires reconciliation. Dates use the existing end-of-day UTC expiry convention. Event times use the named event time zone.
- Internal copy requires a matching owner approval, package, amount, currency, expiry, valid request, exact lead and event, active host identity, matching start and duration, and a current capacity hold. Sent quotes require provider delivery evidence. Never infer duration from defaults. A tentative hold is labeled tentative.
- Existing Office-created holds may lack event links. Current Office requests may lack duration in pricing inputs. Such records need verification before copy appears. Review source workflow changes separately. This reader does not backfill them or authorize changes to earlier quotes.
- A snapshot does not establish immutable approval of every term. Before any later customer-facing work, bind approval to the exact terms, recipient, version and capacity and revalidate immediately before any external action. Payment handling and agreements remain outside this change.

## Verification and rollback

Run `npm test -- closing eddie-widget`, `bash scripts/test-eddy-closing.sh` with a locally available postgres:17-alpine image, the full website and Edge suites, lint, both type checks and the production build. The SQL harness runs the reader and overlap query using synthetic relations inside a network-isolated disposable container. It does not install the migration or test deployed privileges.

Before any future rollout, verify the migration in a separately authorized environment, including denial for public, anonymous and authenticated roles, service-only execution, performance and independent access gates. Verify an empty report separately from unavailability and test positive cases on controlled data. Never create a live quote or payment to test previews.

To pause previews, unset the preview gate. To hide the whole section, unset the closing gate and verify both navigation and direct access. No source-data correction or database rollback is needed to hide the page.

## Phase 5C · Payment and approval safeguards

This local extension depends on the Phase 5A reader. It adds no migration. The review surface remains read-only. It never invokes the Office builder, email, Stripe or a webhook.

- Retire deposit requests inside the general sales response workflow. Previously generated deposit drafts are held. Accepted receipts can still be reconciled. Other sales replies cannot reuse proposal checkout links.
- The existing Office proposal flow has a separate, default-off `EDDY_CLOSING_GUARDS_ENABLED` setting. When enabled, the builder requires the designated owner, an explicit duration, an exact lead, an active assigned host and one matching hold for the deal and event. It continues to support full-price Office quotes only. No deposit percentage or new collection policy is implied.
- Guarded drafts carry a marker. Their quote and checkout checks remain in force even if the flag is later turned off. Unmarked older proposals retain their previous checkout rules when the switch is off. With enforcement on, incomplete old records require review. Keep the switch off until the reader, scope data and rollout are separately verified.
- Require a fresh read at approval and checkout. Check version, recipient, quote body, package, USD cents, payment type, request token, UTC expiry, lead, deal, event, duration, host hold, open replies, delivery and receipt history. Verify the owner before the conditional claim and save a digest of approved fields alongside the existing claim. A digest detects changes and does not grant permission to send. Reusing a session requires matching amount, currency, recipient and linked records.
- A timeout or uncertain send needs reconciliation before retry. Count duplicate receipts once and hold conflicting receipts, lone balances, refunds and excess amounts. Remaining amounts are arithmetic on verified evidence only. No collection is scheduled.

Review the access gates with synthetic records before any future deployment. Existing quota, suppression, provider and outbound controls remain mandatory. A database snapshot cannot lock the external payment provider. A session URL already issued directly by a provider can outlive a hold. Verify session expiration, revocation and race recovery separately before any customer release. Do not retry an ambiguous delivery or reset a marked quote to bypass review.

## Phase 5D · Agreement and confirmation review

The separate default-off `EDDY_CLOSING_AGREEMENTS_ENABLED` switch adds an internal checklist for package, headcount, start, zone, duration, host, remaining balance and logistics. No event is confirmed. Verify the organizer, access details, signatures and staffing manually.

No approved agreement ships with this code. The private `EDDY_AGREEMENT_TEMPLATE_JSON` configuration expects an owner-reviewed baseline with version, approvedBy (the configured owner ID), approvedAt (UTC ISO timestamp with milliseconds), and an ordered clauses array. The candidate is a separate version and clauses object in the current proposal's metadata.closing_agreement. The reader only checks the exact deal, quote and revision. These settings and fields must come from trusted administration. Never accept a caller-supplied baseline.

Changed, extra and missing sections are reported by position or count. A missing baseline, invalid candidate, stale quote or failed lookup gives no indication of agreement. Only comparison results reach the UI. This is text comparison only. Legal judgment, signature verification, contract acceptance and external confirmation remain outside the feature. No template, agreement data or production settings have been installed.
