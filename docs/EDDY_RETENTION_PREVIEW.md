# Eddy retention previews · Phase 2D.1–2D.3

This is a local, default-off release candidate. Keep the two existing read-only pilots unchanged. No live migration, deployment, new evidence or enablement is part of this work.

## How a preview works

1. The Opportunity Calendar on the Retention page and its Morning Sales Brief cards use the same verified due date and planning window. Upcoming windows, holds and archived clues receive no preview handle. Legacy dashboard cards lack a safe source key and point the reviewer to the calendar. A due count means a review is due. It never measures contact permission.
2. Preview requires an authenticated, allowlisted non-anonymous Office account matching both enabled pilot owners. It additionally requires the independent server-only EDDY_RETENTION_PREVIEW_ENABLED switch set to true and EDDY_RETENTION_PREVIEW_KEY set to a dedicated random 32-byte value encoded as 64 hex characters. Neither is supplied here. Never reuse another application key.
3. A five-minute opaque handle binds the owner, exact source, prospect and displayed evidence. The same-origin POST accepts just this handle. No draft is generated on initial render. A click rechecks access, reads one fresh database snapshot, recomputes the calendar window and checks the revision again. Failure or stale evidence yields a reason only. Response caching is disabled.
4. Only a verified completed, paid Teamtastic event can support customer wording. A closed loss has a separate check-in with no implied sale. The templates use first name, reviewed package, event date and seasonal context where available. Their copy is proposed for owner review. Dates are never invented from seasonal estimates. No generative service, mailbox access, message content, agent action, draft queue, send, approval, enrollment, score or task write is involved.
5. The text clears when the user closes the preview or the surrounding details, leaves the page or after two minutes. Closing and reopening requests fresh evidence. A preview remains a point-in-time view. No future sending flow may use it as authorization.

## Evidence boundary

The proposed migration adds an empty private table for evidence of permission specific to the owner, source, purpose, contact and current address. A permission reference must identify the actual supporting record. A future reviewed evidence process must also check the correct organizer, any requested postponement, and both sides of the conversation including manually sent replies. The mailbox freshness indicator alone cannot do that.

The application has no writer for this table. No address, example permission, synthetic exception or blanket approval is seeded. Without verified evidence, every real candidate is held. The private helper compares a normalized address digest, checks for overlap by historical name or address, rejects revoked or expired permission, and requires review of the conversation within the last hour. Conservative matches can hold different people who share a name. The public stable invoker function is service-only and returns a single decision or the selected timing facts. Browser roles receive no execution privileges. Existing Phase 2C holds remain authoritative. Previous Inquiries, external-provider event history and Apollo research never supply a booking or an eligible source.

## Verification and release boundaries

Run the website suite, lint, both TypeScript gates, Edge checks, production build and the local Docker fixture script scripts/test-eddy-phase-0d.sh. The preview SQL file rolls back all synthetic records. Review the private function owner, revocations, evidence process, current grants, response masking and query time on an isolated staging database before any release. A fresh database using the migration alone should return no verified previews.

A later release would first verify the exact migration and deploy the website with previews off. Leave both existing pilots as configured. To withdraw previews, turn only the independent preview switch off and invalidate its key. Existing review lists work without this migration when previews are disabled. Don't drop evidence, grant private-table access, change the shared sender, or enable outreach as a rollback step.
