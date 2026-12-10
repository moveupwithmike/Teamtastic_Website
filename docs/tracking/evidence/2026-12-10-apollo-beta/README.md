# Controlled Apollo beta — December 10, 2026

The first live stage passed: one owner-confirmed Website search returned five candidates and saved all five, with zero search credits and no enrichment requests. Both normal UI confirmation receipts completed. Automatic discovery, enrichment, scoring, warm queues, prospecting, sending, social and ad activation remain off. No payment or game/Host work occurred.

These are research candidates, not interested leads. All five have a title and company name; domain and employee count were not returned. The US/software/50–500 filters were requested, but full identity/fit still needs review before any enrichment. Personal candidate data is intentionally omitted from this repository.

Two issues were found: a missing/invalid result limit defaults to ten, and large assistant context is cut mid-JSON, hiding saved searches. The oversized confirmation was cancelled. The bounded retry succeeded; its verified database ID went through the normal run confirmation. The four-file local safeguard fix remains unpublished. See verification.json for exact scope, restrictions, evidence and remaining stages.

## Final local checks

973 tests / 121 files pass; normal and strict types pass; lint has zero errors and one pre-existing warning. A clean offline install and normal Webpack production build pass in an isolated, source-verified snapshot with synthetic public build bindings. Default Turbopack is blocked locally by sandbox CSS-worker port binding; retain the default hosted build as a publication gate. No configuration changed to suppress errors.

The live requeue safeguard rejected the completed search before making another provider request. Stored data remains five discovered candidates, without contact enrichment. First names and company names are present; complete surnames, domains and employee counts are absent. Apollo says an email is available for all five, which is not the email itself or proof of fit. The run's legacy `apollo_enrichment` label is not evidence that enrichment ran: its decision explicitly records discovery-only, zero credits and no enrichment.
