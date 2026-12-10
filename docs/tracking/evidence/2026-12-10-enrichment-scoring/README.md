# Controlled enrichment and scoring — December 10, 2026

**38 offline checks and15 live database assertions passed.** The same Supabase connector responded again; no credentials, permissions or network/database settings changed. Earlier timeout notes are superseded for database access. No paid provider lookup, automatic activation or runtime deployment occurred.

The synthetic enrichment response was saved through the installed finalizer. Replay kept one candidate/contact/company, email and company domains normalized correctly, and the contact retained its research-seed classification. Scoring returned45 with expired news and69 with fresh activity (24 signal points,0 invented buyer-intent points). Stored scores and history agreed. Email opt-outs and suppressed/not-interested/disqualified contacts were blocked. No messages were created.

The transaction rolled back. Independent readback found zero fixture companies, signals, prospects, candidates, campaigns, enrichment requests, attempts, source runs or opt-outs. The original five Apollo beta candidates remain unchanged. Before/after operating controls match and all restricted flags remain off. Stripe and gameplay/game server/Host were untouched. See live-rollback-verification.json and cleanup-readback.sql.

The connector returns the final cleanup SELECT rather than the preceding assertion detail set. Each of the15 checks raises an exception on failure; the script completed successfully through its post-rollback SELECT. Exact pre-execution SQL is preserved in commit4915111; the current SQL differs only in the status header.

**Still partial:** the automatic worker requires the broad enrichment switch. The older one-shot diagnostic is tied to a previously approved email and saves no contacts, so it was not reused. A reusable, individually approved one-contact capture path, a permitted contact and a current provider credit ceiling are needed before any paid lookup. Live provider enrichment and the subsequent owner-review queue remain unverified.
