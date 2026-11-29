# 12 — Private Sales Office (`/office`)

> **November 21 certification controls:** `/office/final-certification` now has owner-only fixed mail-test and reply-check actions. They call the existing service-authorized Edge certification workflow from the server; credentials never reach the browser. Tests send only between the owner's reviewed addresses and do not activate research/outreach. Actual Safari/Firefox intake and owner inbox/reply evidence now pass. Stripe, the observation window and owner approvals remain pending; see [launch evidence](../EDDY_HOSTED_CAMPAIGN_LAUNCH.md).

An internal, single-operator CRM bolted onto the storefront. Not customer-facing. Everything here reads/writes the same Postgres project as the storefront, always via the service-role client — RLS on these tables exists but only to block anon/browser access outright, not to scope rows per user (see [15](15-Database-Schema-Map.md)).

## Authorization model

`src/lib/server/office-auth.js` implements the entire authorization model: `officeAllowedEmail()` returns one hardcoded email (`OFFICE_ALLOWED_EMAIL`, falling back to `INTERNAL_NOTIFICATION_EMAIL`); `getOfficeUser()` validates the session server-side via `supabase.auth.getUser()` and string-compares the returned email; `requireOfficeUser()` redirects to `/office/login` otherwise. **There is no roles/permissions table — authorization is "is this the one allowed email," full stop.** This is enforced exactly once, in `(private)/layout.js` (`force-dynamic`, calls `requireOfficeUser()`), which every page under the `(private)` route group inherits by directory placement — not by any per-page or middleware check (no `middleware.js` exists anywhere in the repo). This works today because every private page genuinely lives under that directory, but it's a structural convention, not a framework-enforced boundary — a future page added outside `(private)/` would have zero authorization by default.

Login is a magic-link flow (`requestMagicLink` server action): compares the submitted email against the allow-list (constant-behavior redirect either way, avoiding user-enumeration), soft-rate-limits via an `agent_log` lookback (a race window exists — no advisory lock, so two concurrent requests within the same second could both pass), generates a Supabase magic link, and emails it via Resend directly (not through `reserve_email_send`, since this predates any recipient/session existing). The `next` redirect param is validated in `src/app/auth/callback/route.js` to only accept paths starting with `/office`, blocking open-redirect via `//evil.com`.

## Dashboard (`(private)/page.js`) — "Needs Michael now"

Eight parallel Supabase queries surface: interested replies, overdue deal actions, today's calls, automation warnings (failed/blocked/escalated `agent_log` rows), post-call outcomes needing entry, outreach drafts pending review, deals needing proposals, and proposals pending approval/failed. A single batched `prospects` query avoids N+1 lookups. Every card's form action maps to a real, working server action — no stub data or TODOs found here. Uses a hand-rolled Eastern-time day-window calculation (parsing `Intl.DateTimeFormat` offset strings) rather than a timezone library — works, but fragile relative to a proper tz lib.

## Server actions (`src/app/office/actions.js`)

- **`reviewOutreachDraft`** — approve/reject a cold-outreach draft. Only *marks* it approved/rejected; sending happens later, asynchronously, via the separate `send-approved-outreach` Edge Function ([13](13-Outbound-Automation-Pipeline.md)). Silently no-ops with no user-visible error if `decision` isn't exactly `"approve"`/`"reject"`.
- **`updateSystemConfig`** — the Settings page save. No format validation on `prospecting_from_email` (only length-capped); a malformed sender address only surfaces as a failure later, at send time. **Does not expose `proposal_email_enabled`/`daily_proposal_cap` as editable fields** even though the proposal-send flow is gated by both — those can currently only be changed via direct SQL, with no UI indication of why proposal-sending might be silently blocked.
- **`recordCallOutcome`** — thin wrapper around the RPC `apply_post_call_outcome`, which does all validation/state-transition logic in SQL (booking status, deal stage/outcome, task completion) and writes its own `agent_log` row — the one action in this file that doesn't call the local `audit()` helper, an inconsistency (not a bug, since the RPC logs itself).
- **`createProposal`** — drafts (does not send) a priced proposal. Requires the prospect to have an email and `NEXT_PUBLIC_STRIPE_DEPOSIT_URL` to be configured, else no-ops with a slightly misleading generic error code. **The quoted `price` is display-only text in the email body; the actual `deposit_url` embedded is always the single global flat Stripe Payment Link** — there is no per-proposal, per-price Checkout Session. A custom $8,500 proposal still sends the client to the same fixed-amount deposit link used everywhere else in the repo (see [16](16-Payments-and-Stripe.md) for the full scope of this pattern). A unique index allows only one active proposal per deal; a second attempt surfaces a raw Postgres constraint-violation string to the UI rather than a friendly message.
- **`approveAndSendProposal`** — the "approve and send" combined action (unlike outreach drafts, proposals send in one step). Uses an atomic conditional UPDATE to claim the proposal before sending, correctly preventing a double-send race (contrast with the softer race in the magic-link rate limiter above). Gated by the same `reserve_email_send` RPC as every other sender in the repo; sends from the transactional identity (`INTERNAL_NOTIFICATION_EMAIL`), not the cold-outreach sender, since proposal recipients already had a call. **A genuine correctness gap**: if the Resend send succeeds and a subsequent `deals` update throws (e.g. a transient DB error), the `catch` block marks the proposal `"failed"` even though the customer already received the email and the `messages` table already recorded it as `sent` — the two records can end up disagreeing about whether the send actually happened.

All actions redirect raw Postgres/Resend error text into the URL query string rather than mapping to user-safe messages — consistent throughout the file, acceptable for a single-admin tool but worth noting as a pattern.

## Prospects pages

List page sanitizes free-text search input (strips `,()%`) before interpolating into a Supabase `.or(...ilike...)` filter string — a hand-rolled escape adequate for this specific filter syntax, not parameterized binding. Detail page fires ~9 parallel queries (company, leads, messages, bookings, tasks, deals, agent_log, outreach_drafts, proposals, deal_payments) and merges them into one chronological timeline — fully wired to real data, read-only (no forms live here; all mutations happen from the dashboard).

## Activity feed (`(private)/activity/page.js`)

Read-only page, no server actions/mutations. Queries `agent_log`, `source_runs`, and `prospect_score_history` for the trailing 24 hours and merges them into one timestamp-sorted timeline via the pure `mergeActivityTimeline()` helper in `src/lib/server/office/activity-feed.js` (unit-tested in isolation, no Supabase/auth calls — mirrors the `hot-lead.js` precedent rather than the `"use server"` mutation-module pattern used elsewhere in `src/lib/server/office/`). Exists so Michael can see what the automated research→scoring→drafting pipeline actually did overnight — every agent decision, pipeline run, and rescoring event — rather than only inferring it from the absence of an error in the daily report ([14](14-Lifecycle-Emails-and-Deliverability.md), which itself now surfaces a subset of this same window: open incidents, hot-lead drafts, revenue, and pending outreach drafts).

## Schema notes worth flagging

- `deal_stage_history` and its populating trigger exist and run, but **no office page ever displays it** — pure unused audit trail today, likely reserved for a future "time in stage" report.
- `proposals.metadata` (jsonb) is defined and never read or written by any office code.
- Deals are only ever *created* by DB triggers reacting to bookings/Stripe events, never by an office action — the office layer exclusively *advances* existing deals.
- The office's schema dependencies span five migrations, not just the three primarily about "the office" (`milestone1_deal_pipeline`, `milestone2_office_foundation`, `milestone2_proposal_index`) — `outreach_drafts.sequence_step` and both `system_config` outbound flags the Settings page reads come from later `milestone3`/`sequence_followups` migrations.

## Gaps (ranked)

1. **No UI to control `proposal_email_enabled`/`daily_proposal_cap`** — the dashboard's proposal-send flow depends on both, but they're DB-only toggles with no Settings-page exposure.
2. **Partial-failure inconsistency in `approveAndSendProposal`**: a `deals`-update failure after a successful Resend send can leave `proposals.status='failed'` while `messages` shows `sent` for the same event.
3. **Custom-priced proposals still use a flat, unrelated deposit link** — the quoted price is cosmetic text, not a real charge amount (repo-wide pattern, see [16](16-Payments-and-Stripe.md)).
4. **`reviewOutreachDraft` silently no-ops on an invalid `decision` value** with no user-visible error.
5. **Single hardcoded-email authorization model, enforced once by directory placement** — not designed for more than one operator, and a future page outside `(private)/` would need to remember to add its own check.
6. **Soft race condition in the magic-link rate limiter** — no advisory lock, so concurrent requests within the same second could both pass the "1/minute" guard.


## November 21, 2026 — Eddie sales workspace

Eddy campaigns now includes audience/limits editing while paused, company event evidence, source-backed personalized drafts, research-contact review, prospect history/next actions, and actual cost/revenue reporting. The main customer queue retains its production-only filter. `/office/roi` adds a separately labeled lifetime campaign report. See [Eddie sales workspace](25-Eddie-Sales-Workspace.md) for implementation, limitations and deployment requirements.

## November 29, 2026 — reporting and daily operations follow-up (unpublished)

The local six-file source/test repair adds one shared ROI response validator to the Command Center and Lead-source ROI page. Transport success with missing or malformed report data now produces unavailable sections rather than zero business activity; genuine complete zero reports remain valid. Analytics and Meta connection cards reuse the existing freshness/account-binding helper and query the latest saved report. Provider failures or wrong/stale accounts cannot appear verified. Morning brief history explains that a sent status alone does not establish inbox arrival. No backend, schedule, credential, permission or provider write path changes.

Live pre-release reads confirmed the November 29 reporting schedule and internal daily report, 24 queued actions, and provider-delivered report evidence. Transaction-only test tasks proved completion/cancellation filtering and were rolled back. Normal owner task completion and inbox placement remain separate limits. Source is not published; see the module assessment and November 29 evidence for checks, readiness and approval state.

### November 29 approved publication and live verification

The six-file follow-up above is now published via PR #11, merge `d6a2853d280b0d113d933185a043e45547db9b21`, READY production `dpl_CkTnaP6LPXeNL5RiwZMeq6pLRvNb`. All four provider cards verify live; ROI totals agree with database results; My work retains 24 actions and briefing history shows the acceptance/inbox distinction. The owner confirmed November 29 inbox arrival. Missing/malformed/error paths retain controlled rendering tests; no provider/database failure was injected live. Operating configuration hash remains identical. No schedule, backend, gameplay/Host or restricted control change. See the November 29 module evidence for proof and limits.

## November 29, 2026 — brand and draft-only setup (unpublished)

The isolated eight-file source/test repair aligns Social account form values with installed account-type constraints while mapping old organization/person submissions for compatibility. Per-control presence markers let unchecked controls save false without altering unspecified controls. New destinations explicitly start write-disabled. Account/item manual flags block the provider dispatcher even if other flags are enabled in a test fixture.

New and edited Voice wording defaults to review-only. Review-only writes clear approval evidence; edited copy requires a fresh explicit approval, and blank edits are rejected. Voice/account/config read failures show a generic unavailable message and hide mutation forms. No database, dependency, credential or schedule change is required.

Actual manual draft saving works with a disconnected destination, without a token or enabled generator. Connected storage checks used the exact tested server-action payload inside a rolled-back transaction. Real brand entries/accounts remain absent; five starter entries and a proposed destination are review artifacts only. Automatic generation/public publishing remain unverified and Off; non-LinkedIn automatic adapters remain unfinished. See the module assessment and November 29 brand-draft evidence for tests, live observations, cleanup and explicit limits.

## November 29, 2026 — brand setup publication follow-up

Supersedes the unpublished brand setup status above. The exact approved eight-file fix merged through PR #13 (`d4bffd009764ab979a36c92c1fc9fa05a9907784`); production deployment `dpl_Dt3bETHJPZuHoAsbQtXMonKBejDJ` is READY. Signed-in Chrome confirmed the manual-default destination form, all social/write controls Off and review-only voice default. No form was submitted. Save/edit/error and provider blocking retain automated and rollback proof. Final controls hash and counts are unchanged: zero accounts/voice entries, 19 distribution items. M16/M17 remain Setup/approval missing pending exact owner wording and destination choice. No credentials, schedule, permissions, social publishing or outbound activation; Stripe stays simulated and gameplay/Host untouched. Evidence: `docs/tracking/evidence/2026-11-29-brand-draft-setup/verification.json`.

## November 29, 2026 — owner-approved central brand configuration

The owner approved the revised wording and ten hooks for draft use. Existing `social_voice_entries` now hold 26 entries; no schema change was needed. Matching tags, body, labels and examples are editable centrally, and edited metadata invalidates approval. A pure composer/Office GET preview selects applicable hooks by declared audience/objective/channel, composes approved paragraphs, checks prohibited phrases and channel length, displays review guidance and returns no publication approval. It has no provider/database mutation capability. Eddie social context now requires explicit approval and includes hooks, tags and guidelines. The configured scheduled-generator path uses this same composer for corporate/manual-only drafts but stays Off. No live automatic cycle/public delivery claim. The LinkedIn company-page destination is disconnected and manual-only, with empty credentials and no public URL/provider ID pending owner input. Full guidance: `docs/planning/TEAMTASTIC_BRAND_CONFIGURATION.md`; evidence: `docs/tracking/evidence/2026-11-29-approved-brand/verification.json`.

Publication follow-up: PR #15 merged (`3057958ac41574189b348162a51b55a7782028d4`); READY production passed signed-in corporate/remote/customization GET previews, three varied corporate hooks, retained quote qualifiers and manual/disconnected/Off controls. No saved post or permission/control change. Post-preview counts remain 26 approved entries, one safe disconnected destination and 19 existing items; configuration hash unchanged.

## November 29, 2026 — read-only advertising setup

Step 3 verified both accounts in USD/New York with zero campaigns returned, no Website mappings or manual cost records and monitor/writes Off. Reporting v29 retains currency/campaign IDs, rejects unknown metrics, separates overlapping Meta action types and identifies bounded activity coverage; it never populates the manual USD ROI ledger. Provider probe v14 adds exact-account bounded Meta inventory GETs. All reviewed deployed files match staged candidates; the pre-existing live reporting authentication helper is preserved rather than replaced by a differing local helper. Unsigned requests return 401. Website wording clarifies ledger/provider separation and unproven stop/recovery. No schema, credentials, permissions, budget, schedule or operating flag changed. Real supported budget/stop/recovery proof requires a selected campaign and remains deferred. Evidence: `docs/tracking/evidence/2026-11-29-advertising-readonly/verification.json`.
