# Saved-contact lookup — December 12, 2026

**Published and live verified in PR #44.** Public Website deployment `dpl_FXawDAKdWTCJc4EVaqatJrEfbXB3` is Ready at main `ecf8ad5`. First-name and full-name requests both find Ashley correctly. [Live results](release-verification.json) and [transcript](live-transcript.md). Ashley contact/company/task and all operating controls remain unchanged.

## Problem

Ashley exists as a research_seed contact. Eddy's general snapshot includes only production contacts, so a normal question could receive the incorrect answer that she did not exist. The old-code regression reproduces this failure. The prior draft-only path could resolve Ashley separately, explaining why drafting worked while ordinary questions failed.

## Update

A dedicated read-only path handles explicit saved-person lookups by name or exact prospect ID before any model call. It searches saved contacts beyond the top-25 customer list, verifies production/research classification and labels research contacts separately. The answer provides saved identity/company fields, the recorded fit score and Office record path. It states that fit is not buying interest or authority, and saved data has not been independently refreshed.

Ambiguous or incomplete matches require an exact ID. QA, unclassified and restricted-status records do not gain access or outreach permission. Query errors report inability to check, rather than pretending the person is missing. Company failures preserve an honest found-contact response without invented company facts. No writes, RPCs, enrichment, model call, draft, scheduling or confirmation action occur. The authoritative customer snapshot/filter and totals remain unchanged.

Recognized phrases include “Find Ashley”, “Can you find Ashley in the contact sales system?”, “Tell me about Ashley Kelly”, “Do you have Ashley?”, “Is there Ashley in contacts?”, “Show Ashley’s record”, “Where is Ashley Kelly?” and an exact ID lookup. Arbitrary chat phrasing/provider discovery still use existing routes. The general model prompt now explicitly warns that bounded customer context cannot prove a contact does not exist.

## Tests

77 focused tests pass; full Website suite passes 1,122 tests in 127 files. Standard/strict types and isolated production build pass. Lint has zero errors and one existing image warning. Tests cover incorrect missing-contact regression, exact ID/name queries, name ambiguity, directory limits, record classifications, restricted statuses, missing/company/query errors, literal input, no writes/provider/model calls, preserved ordinary sales questions and unchanged customer filtering.

## Release and boundaries

Publication and live verification completed. The earlier preparation checks remain dated evidence. No database migration or configuration change is needed. Rollback is the prior Website revision. Ashley contact and review task must remain unchanged; no task completion is authorized. Enrichment, outbound, social, Reddit and ad writes remain off. Stripe untouched/simulated. Gameplay, server and host dashboard untouched.
