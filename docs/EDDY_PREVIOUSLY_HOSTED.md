# Warm Prospects — Events You Hosted for Other Providers

Michael hosted these events on behalf of other providers. The contacts are potential warm prospects for a future Teamtastic launch. Keep this review separate from Teamtastic customers, bookings, active deals, forecasts and campaigns. A tier describes a role in a provider’s event. It grants no outreach permission.

The private Office page at `/office/warm-prospects` reviews contacts from events hosted for other providers. The page has no draft, send, approval, campaign enrollment, export or promotion action. A tier never grants permission to contact anyone. The module does not modify website forms, sales reporting, booking workflows or sales automations.

## Access and private data

The server first verifies the Office session and checks the user's email against a single explicit server setting, `EDDY_WARM_PROSPECTS_OWNER_EMAIL`. The Office allowlist alone is insufficient. Missing or ambiguous configuration fails closed.

The migration `20261231023958_eddy_previously_hosted_review.sql` works with the existing private staging table. It also creates that table on fresh databases without changing the sales queue. The security-invoker view exposes a limited projection to the backend service role. It receives column SELECT grants without schema usage, email access or write privileges. Keep the private schema unexposed and the service key on the server. The page does not put search terms in URLs.

## Release dependencies

1. Test the migration with `supabase/tests/eddy_previously_hosted.sql` on a local stack. The SQL test uses synthetic rows and rolls back. Run the frontend tests under `src/app/office/(private)/warm-prospects`.
2. The reviewed workbook digest and Contacts sheet row number form the key. A separately provisioned private import joins the reviewed evidence to the existing staged records. Keep it, the source workbook and any populated previews out of Git. No private data is required to build or test the application.
3. For a future authorized release, check the target migration history and confirm the staged cohort, then apply the module migration and private evidence import. Set the owner email through private server configuration. Validate that the owner can read the full cohort and that all other sessions are blocked. Empty, incomplete or unrecognized evidence must show an unavailable message.
4. Withdrawing the feature requires removing its navigation and route, and revoking its view and column privileges. Preserve staging data and unrelated sales reporting.

## Tier rules

A contact receives the highest supported role on their reviewed row. A company name alone never transfers a role to another person. A hold or exclusion, incomplete identity or missing email match takes priority over role evidence.

- Tier 1 — Named on provider bookings. A provider explicitly named this person as a booking contact. If a different event establishes that role, the row shows its date beside the evidence.
- Tier 2 — Multiple events. The provider named the same person as an event contact on different dates. This alone cannot establish an organizing or buying role.
- Tier 3 — Event contacts and support. This includes named contacts and people involved in logistics, invoicing or payment. Purchasing authority remains unconfirmed.
- Tier 4 — Needs review. Verify the identity or role when evidence is limited, unavailable or incomplete. Holds and exclusions stay in place.

The cohort is a reviewed snapshot. Its source excludes January and February 2026. There is no background refresh or outbound work. Updating the cohort requires a new evidence review, cohort validation and tests.
