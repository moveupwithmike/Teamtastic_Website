# Website review release — December 13, 2026

Owner-approved publication of the previously local Website review edits. Reconciled cleanly onto current main a51f338; original draft was preserved during checks.

- New /game-show offer: $249 per group,60minutes,up to15players; central price constants used in pricing, homepage FAQ/schema and offer cards.
- Date/headcount/package capture through the existing protected intake; server rejects missing date, non-integer or above15 headcounts. Starter enquiry success does not offer an unrelated deposit checkout.
- Catalogue59 unique experiences, collections and alternate-name search; hosted-only pages omit free-game launch buttons and unknown duration/size. Website catalogue text only; game engine/server/Host are untouched.
- Website pricing, comparison's Teamtastic column, navigation and sitemap updated. Added permanent redirect /games/zoom-in to /games/zoom-in-image to preserve older links.

Validation:1141 Website tests/129files, standard/strict types and production Webpack build pass. Lint zero errors/one existing unrelated img warning. Built local HTTP checks cover offer/pricing/catalogue/hosted-only pages/sitemap and308redirect. Native browser verifies category filtering, Buzz In alias search, no hosted-only free launch and max15 player validation.

No valid enquiry was submitted, no email or payment initiated, no controls/schema/provider settings changed. Local secure form correctly disables submission without a site key; actual hosted verification is part of release acceptance. Enrichment/outbound/social/Reddit/ad writes remain off; Stripe simulated. Ashley contact/company/task hashes unchanged.

The approved release is tracked by its GitHub PR and deployment checks. The final task report records the production acceptance result; these logs are pre-publication checks rather than a new full Eddy-module audit.
