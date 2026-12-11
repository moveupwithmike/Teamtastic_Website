# Owner research-review completion — December 11, 2026

Prepared and tested; Website and database function remain unpublished/uninstalled. Ashley’s real task remains open.

My work has a **Mark review complete** form with a required owner attestation. The server action verifies the current Office session/allowlist itself, ignores actor fields supplied by the browser, preserves the displayed task timestamp’s microseconds and calls one new server-only database function. Success/replay/error messages distinguish a completed review from an already completed or changed review. Completing the task grants no outreach approval and changes no contact, score, classification or production sales count.

The proposed function locks the contact then task, checks the manual-enrichment source, current research classifications, suppression, current status and displayed version, and saves completion plus one owner audit together. Audit failure rolls completion back. A duplicate completion returns already-completed without adding a second audit. Missing/changed/blocked records fail closed. It uses SECURITY INVOKER with an empty search path; only service_role can execute it through the owner-authorized Website action. Anonymous and ordinary signed-in database roles are denied.

The database probe found that the shared rollup view lets a parent research label mask an explicit task QA/production label. Both visibility and completion now also check the latest explicit task label. No shared classification view or existing access policy is changed.

**Verification:** 29 assertions passed against the exact proposed function in the installed Website database, inside a single rollback-only transaction with labelled disposable records. This includes actual service-role execution; actual anonymous/authenticated execution denial; atomic audit failure; duplicate replay; stale versions; suppression; conflicting classifications; cancelled/wrong-source/missing tasks; original Ashley contact/task and full configuration preservation. Independent readback found zero fixture contacts, tasks, audits or trigger, and the proposed function absent. Sequential replay was tested; a separate concurrent browser double-submit was not performed.

The [database probe](database-check.sql) must run after the proposed migration inside `BEGIN`/`ROLLBACK`; it is not an installation script. The prepared migration is [here](../../../../supabase/migrations/20261211194528_website_owner_research_review_completion.sql). Website tests, types, lint, build, hashes and exact limits are in [verification.json](verification.json). Existing shared-project security advisories were read; this scoped repair does not certify unrelated objects. Candidate function grants/invoker behavior are verified by the rollback checks.

**Release order after approval:** install only the new restricted function, independently verify its exact source and permissions, publish the Website package, then complete a disposable research-review task through signed-in My work and verify its audit and removal from open research reviews. Keep Ashley unchanged unless explicitly asked otherwise. Current production source and database are unchanged by this preparation.

**Rollback:** revert the Website to the previous runtime revision, then remove only the new function using [rollback.sql](rollback.sql), without CASCADE. No existing function, policy or data conversion is replaced.

Enrichment, outbound/prospecting, social, Reddit and ad writes stay off. Stripe untouched/simulated. No provider requests, emails, real payments or gameplay/game-server/Host changes. Chat draft grounding remains the next separate repair; this package does not implement task reopening or authorize outreach.

References: [Next.js Server Functions](https://nextjs.org/docs/app/getting-started/updating-data), [Supabase roles](https://supabase.com/docs/guides/database/postgres/roles).
