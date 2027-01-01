# Eddy prospect research · Phases 3A through 3C.3

Local, read-only candidate. No live database, website or configuration change is part of this work. The module has no dependency on the proposed Phase 2D migration.

## Access

The dynamic Office route /office/prospect-research requires a verified Office session. Its navigation item and data reader independently check the server-only settings below. No existing pilot or automation setting turns it on.

- EDDY_PROSPECT_RESEARCH_ENABLED must be exactly true.
- EDDY_PROSPECT_RESEARCH_OWNER_ID must match the non-anonymous Office user's ID.
- EDDY_PROSPECT_RESEARCH_SEARCH_IDS must contain the approved saved search IDs as a comma-separated list of one to ten unique UUIDs. For the initial review include only the two completed Apollo searches from December 10 and 16, 2026. Never select the latest N searches automatically.

Leave all three settings unset until separately authorized. The dashboard has no query parameters, action, chat listener, enrichment, provider request or contact link. Existing Office authentication, sign-out and navigation remain in place. Removing the independent enablement setting hides the page without changing existing pilots. No change to the scoring or delivery workers is required.

## Reading the data

The proposed stable database function reads a single snapshot. It accepts only completed, approved, discovery-only Apollo searches with receipts. The application reconciles every selected ID and created count. A missing search, extra record, duplicate ID, unknown status, stale snapshot, excess signals or invalid company join fails closed. Empty results never stand in for failures. Names, titles, labels and review states are projected for display. The public function is invoker-only with service-role execution. A private stable helper compares the exact candidate against previously hosted contacts without granting access to their work addresses.

The original cohort has 21 people and 19 normalized company names. Seventeen are discovery-only, one had no match, and three have a matched enrichment and research review task. Five other Apollo records are not part of these two searches. The cohort has zero linked signals at audit time. Counts are derived at runtime. A no-match result stays visible for research and prevents any automatic retry. A missing domain or first name does not qualify a contact. Name grouping never promotes a second contact to enriched status.

Restrictions, identity conflicts, sales overlaps and historical matches withhold details. Company-name matching can hold unrelated companies with similar names. Unenriched people lack verified contact addresses and cannot be cleared for outreach. The module provides no contact authorization.

## Timing evidence

Role fit describes a title. It is never evidence of buying interest. The reader accepts only reviewed HTTPS announcements on the matched company's exact domain or www host, with an explicit publication timestamp, observation time, review timestamp, future or current event date and unexpired record. Dates are UTC. The maximum publication age is 30 days. Query strings, credentials, unrelated news, ambiguous dates, conflicting duplicates and adverse headlines cannot establish timing. The display uses plain source text. It never loads an article or calls a model. Same-title syndication and duplicate URLs count once.

For this initial release raw_data.published_at must be an ISO timestamp with a time zone and raw_data.event_date a calendar date. The existing collector records article_seen_at, which cannot prove publication. A future separately reviewed evidence process must supply missing fields and the review record. No automatic collector changes, external source verification, scoring writes, approval or messaging are included.

## Phase 3C.1 and 3C.2 · Research priorities

The optional list requires EDDY_PROSPECT_PRIORITIES_ENABLED to be exactly true on the server in addition to all three existing access checks. Leave it unset until separately authorized. Removing it restores the company view alone. This change uses the same saved-search snapshot and needs no additional migration. The original 3A/3B database reader is still a prerequisite for live use.

Every visible person appears once in the priority list. Restricted people remain count-only. Only an enriched individual with an open or in-progress review, a relevant role, a unique company match and current reviewed evidence can appear under dated activity. The earliest event per person wins. Ties use the newest publication, then company and name. Publication evidence expires at the earlier of its stated expiry or exactly 30 days. Negative, conflicting and unverified current reports block promotion even alongside positive evidence. A company name alone cannot transfer activity to another person.

Undated work is grouped by the next missing fact. No-match and completed reviews remain outside the ranking. Title fit indicates possible relevance only. The list adds no sales counts, Morning Sales Brief changes, tasks, new lookups, drafts or delivery actions. No score or review status is persisted.

Use the fictional fixtures in page.test.jsx to verify the default-off view, owner gate, 21-person reconciliation, shared names and domains, expiry, ordering and holds. The browser receives no candidate or company IDs. The route renders server-side without a new endpoint.

## Phase 3C.3 · Morning Sales Brief

The optional summary on both Office surfaces also requires EDDY_PROSPECT_BRIEF_ENABLED to be exactly true, with the same verified user authorized for both the sales brief and research. Leave this flag unset until separately approved. Neither the brief nor retention pilot enables research. Removing only this flag hides the summary and skips its extra snapshot read.

The six queues and the Opportunity Calendar keep their existing data. There is no reliable prospect key shared by the two display contracts. The summary shows separate counts from saved searches without adding them to tasks or matching on names. It supplies the next event date when verified. Full evidence stays on the owner-only research page. Completed, unmatched and withheld records do not create work. An incomplete or stale research snapshot, a timestamp difference over one minute or a UTC day change makes the summary unavailable while preserving the rest of the brief.

Test both morning-sales-brief suites with the prospect-research fixtures. Verify disabled access, overlapping groups, missing evidence, no raw research fields in the client response and unchanged calendar and task totals. No additional migration, job or sending path is required.

## Testing and release boundaries

Run npm test, both type checks, lint and the production build locally. Run bash scripts/test-eddy-phase-0d.sh only in the disposable Docker environment. The additional SQL fixture exercises synthetic records, access denials, archive and suppression conflicts and zero operational writes. Validate invoker privileges, the private helper owner, execution time and results against a staging copy before any future rollout. Never run SQL fixtures against a shared project. The two read-only pilots, active deals, Previous Inquiries and Warm Prospects stay separate.
