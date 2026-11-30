# News-provider recovery — November 30, 2026

The Website now persists a pause for temporary news outages as well as throttling, stops the batch, retains companies for retry, and labels outage versus rate limit accurately. Both news-consuming functions are deployed; their auth and non-news helpers were preserved.

GDELT still returns429. This release does not certify a successful live article retrieval. One follow-up was held by the saved cooldown without contacting GDELT. No source or sender was enabled.

See `verification.json` for tests, limits and deployed versions. `controls.json` independently proves unchanged operating state. `connected-pacing.json` is a rollback test. MCP queries twice returned internal errors, so the existing configured CLI was used for the bounded read/rollback checks.
