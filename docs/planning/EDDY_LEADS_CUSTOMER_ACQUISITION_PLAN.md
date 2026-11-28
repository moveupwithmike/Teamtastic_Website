# Eddy Leads: first paying customers and repeat business

**Audit date:** November 21, 2026 (America/New_York).  
**Status:** E01–E05 implementation in progress. The initial audit below is historical; the execution status here and [repair evidence](../technical/EDDY_INQUIRY_RECOVERY.md) describe subsequent deployed changes.  
**Primary outcome:** A genuine customer pays for a deliverable Teamtastic event, the payment is reconciled to the correct opportunity, and event preparation has an owner. Then repeat this with positive contribution margin.

Eddy is the product name used here; existing code identifiers use `eddie`. Extend those modules rather than renaming them as part of this work.

## Current execution status — November 21, 2026

| Ticket | Implemented and verified | Still required for acceptance |
| --- | --- | --- |
| E01 | Shared database/deployment identity documented; targeted reconciliation migrations deployed; no blanket data reset. | Production has a manual-upload identity rather than a verified Git SHA; required launch certification/sign-off remains outstanding. |
| E02 | Atomic CRM sync/tasks, provenance filtering, notification delivery/idempotency, date capture and replay tests are deployed. Michael subsequently confirmed all historical inquiries were fake; the 10 inquiries and linked fake CRM records were removed and the action queue verified empty. | No historical inquiry review or delayed-confirmation release remains. Future genuine inquiries must use the repaired workflow. |
| E03 | Exact-amount payment requests, payment/refund reconciliation and commercial handoff deployed. Transactional live-database payment rehearsal passes. | A real Stripe sandbox Checkout/provider-webhook exercise remains unverified after expired test credentials; preserve the owner's simulations-only decision recorded in repair evidence. |
| E04 | Paid Operations handoff, portal access/RLS, server event lifecycle, grading/results, feedback and completion pass rolled-back database rehearsals. | Actual browser/host experience, primary/backup staffing, capacity and the applicable manual delivery checks need verification. No real event was run by these tests. |
| E05 | Gmail ingestion, suppression, stop-on-reply, action queue and daily report are restored. Missing nurture stop-condition RPC now deployed and transactionally tested; its incident is resolved. | Proposal sending is still disabled and launch certification is incomplete. Nurture remains off pending review of its copy/eligibility and activation; this repair does not authorize external messages. |

Latest live check after owner-authorized cleanup: zero inquiries, prospects, deals, sales-call bookings or notification deliveries; the daily action queue is empty. Three stale tasks linked to already-resolved incidents were also closed. No payment or delivery event was changed. No new customer payment is claimed. A targeted Next.js 16.4.6 security update passed tests, a production build and deployment checks; remaining dependency advisories are documented in the repair evidence. The sprint is not fully signed off while the acceptance items above remain open.

## 1. Recommendation

Start with one hosted corporate game-show offer and one buyer segment. Recover the inquiry-to-payment path, review existing inquiries, and run a small founder-led campaign. Build a thin goal-and-next-action layer on top of the existing CRM. Expand automation after actual replies, payments, and completed events establish what works.

**Selected first offer:** Hosted corporate game shows, confirmed by Michael on November 21, 2026.

Proposed initial audience: US remote/hybrid companies with roughly 25–250 employees; People Ops/HR managers, executive assistants, and team-event organizers. This is a testable hypothesis, not a proven best customer profile. Keep corporate and family audiences separate. Offer details, supported games/group sizes, pricing, minimum margin, host capacity, and campaign budget need Michael's business decisions before activation. Use existing approved pricing rules; this document does not authorize new prices, discounts, spending, or outreach.

Given the date, test available year-end events where delivery is feasible and January kickoff events. Do not promise December capacity from a generic calendar connection indicator.

## 2. What the audit established

### Evidence and limits

- Repository `.env` URL and `supabase/.temp/project-ref` both point to `cutcpkegxwhnafrvfbcd` (Teamtastic Games). This shared project contains the CRM used by this checkout. A separate project named Teamtastic Website has a smaller schema; its name alone is not evidence that the application uses it.
- Live inspection covered tables/columns, selected RPC existence, configuration switches, readiness snapshots, aggregate records, incidents, scheduled jobs, migration history, and deployed Edge Function inventory. The deployed Vercel commit and runtime environment were not verified. Conclusions about local code requiring missing schema are compatibility findings, not proof that that exact code is deployed.
- Existing August assessments are historical. In particular, the documented V6.2 policy is a useful target, but its classification and milestone objects are absent from this connected database. Documentation saying “deployed” is insufficient evidence now.
- Seven lead rows, four prospect rows, four deals, and five booking rows exist. Their commercial authenticity was not established. The lead/booking `synthetic_test` markers are unset; that does not establish production provenance. Do not classify all of them as genuine or all as test data.
- No rows exist in `proposals`, `payment_requests`, `stripe_events`, or `deal_payments`. This is no recorded payment evidence in this CRM, not a claim that Teamtastic has never received money elsewhere.
- There are 14 pending notification deliveries: seven customer confirmations and seven internal emails, created November 15–18, with zero recorded attempts. These are 14 notifications, not 14 distinct inquiries.
- The latest inspected readiness snapshot (November 21, 15:45 UTC / 10:45 a.m. Eastern) is blocked on stale lead notifications. Two open high-severity incidents report CRM prospect-sync failure and a missing `lead_nurture_stop_reason` RPC.
- Master and native booking switches are on. Booking settings label Calendar and Zoom connected; six booking messages are recorded delivered. Fresh provider authentication, inbox placement, browser booking, and event fulfillment still require verification.
- Inbound auto-replies, internal notifications, Gmail ingestion, proposals, prospecting, research/scoring/drafting, follow-ups, nurture, lifecycle emails, and daily sales reports are off. Many corresponding cron jobs are active: scheduler success does not mean the worker did customer work or even passed its feature gates.
- A fresh, error-free Search Console reporting snapshot and one campaign-pack row exist. This does not establish the effectiveness or connectivity of other marketing channels.

### Existing capability versus next work

| Area | What exists | Improvement or verification needed | Priority |
| --- | --- | --- | --- |
| Public inquiry capture | Validated `/api/leads`, Turnstile, rate limits, submission deduplication, attribution, corporate/family routing | Prove form → CRM → task → owner alert → customer confirmation in the deployed environment | P0 |
| CRM and next steps | Deals, tasks, hot-intent handling, due dates, response drafts, Office dashboard | Repair schema compatibility; classify records; show unavailable reporting explicitly; give each real opportunity one owned next action | P0 |
| Lead delivery | Notification outbox, retry job, shared email helper | Repair prospect sync and pending delivery handling; review backlog before any delayed resend | P0 |
| Payment | Per-proposal payment requests, exact-amount Checkout Sessions, webhook, proposal reconciliation logic | Verify deployment/schema agreement, lead/deal matching, paid status, payment-kind semantics, retries/refunds | P0 |
| Booking/capacity | Native intro-call booking, holds, host capacity, Calendar/Zoom integration | Distinguish a booked sales call from a reserved paid event; verify available hosts and an exact event slot | P0 |
| Outbound | Apollo discovery/enrichment, signals, scoring, grounded drafts, approved sender, sequences, Gmail classification | Restore required database support and provider access; launch a measured five-message weekday pilot | P1 |
| Eddy commands | Conversational context, signed confirmations, allowed actions, idempotency receipts in source | `eddie_action_receipts` is absent live; confirmed actions cannot be treated as operational until reconciled | P0/P1 |
| Conversational prospect search | `eddie-lead-search.js`, protected search workflow in source | Live `protected_lead_searches`, source approvals, and supporting config are absent; research is not enrichment or outreach | P1 |
| Campaigns/content/search | Campaign asset packs, tracked links/results, Search Console suggestions; broader social tooling in source | Campaign creation currently requires a current scored organic signal; provide an owner-approved offer route so a disconnected radar does not prevent launch | P1 |
| Fulfillment and retention | Shared clients/portal, event completion/results, feedback, rebooking eligibility; deployed feedback and recap functions | Agree on cross-app ownership, verify the paid handoff, connect Eddy's tasks and reports to the existing system | P1/P2 |
| Learning | Call outcomes/loss reasons, audience snapshots, growth briefs and experiments, lifecycle templates | Use genuine outcomes; add explicit objections and small-sample experiment decisions | P2 |
| Profitability and goals | Attribution and growth experiment foundations | Add the thin commercial-goal record, delivery costs, contribution-margin view, and weekly decision loop | P1/P2 |

### Specific compatibility risks to fix first

1. `notify-new-lead` source selects/inserts `prospects.audience_type`; the live prospect schema inspected lacks that column. The open sync incident is consistent with this mismatch. Capture the exact provider/database error in a safe log to confirm the complete root cause before patching.
2. The live database lacks `lead_nurture_stop_reason`; the open incident explicitly names it. Nurture must remain off until stop-on-payment/reply/opt-out behavior is verified.
3. `src/app/api/stripe/webhook/route.js` inserts `stripe_events.stripe_payment_intent_id`; that column is absent live. The audited code would fail this insert against the inspected schema. Reconcile the complete payment contract and verify the deployed receiver, rather than adding one column and assuming completion.
4. `production_record_classification_status`, its classification ledger, and `system_config.sales_reporting_since` are absent. `live-records.js` fails closed when those reads fail, so an empty dashboard can mean unavailable classification, not zero business activity.
5. `eddie_action_receipts`, protected search tables, social tables, and autopilot configuration referenced in source are missing live. Restore only dependencies required by the launch slice, with clear unavailable states for deferred modules.
6. Launch state and final-certification tables contain no rows. The live readiness snapshot's short check list is not proof that the full documented policy is installed or satisfied. Inspect the current launch RPC definitions before activation.

**Migration caution:** The database is shared with Games and contains substantial newer event operations. Do not replay all historical website migrations. For example, `20260907153033_clean_start_baseline_and_eddie_filtering.sql` includes a dated bulk reclassification and closes open deals. Its historical approval does not authorize applying those data changes to today's records. Create a targeted additive reconciliation after checking actual schema and preserve customer/event history.

## 3. First build: repair and prove the revenue path

These are the first implementation tickets, in dependency order. Estimates should be set after the deployment/schema comparison; do not promise a launch date before that work is understood.

| Ticket | Work and existing modules to extend | Completion evidence |
| --- | --- | --- |
| **E01 — Deployment contract** | Record deployed website commit/project/environment, connected database, relevant schema/RPCs, Edge Function versions, provider/webhook endpoints, and feature gates. Separate source-only features from live ones. | A reviewed compatibility inventory; a narrowly scoped reconciliation migration and rollback procedure; no blanket reset or shared Games regressions. |
| **E02 — Recover inquiries** | Repair CRM sync and notification prerequisites in `notify-new-lead`, shared email helpers, and the relevant schema. Restore minimum provenance/reporting support. Review the seven form records and linked tasks/deals individually. | Each record has a documented production/test/spam/duplicate/unresolved disposition; genuine inquiries have an owner and next step. Fresh controlled intake creates one lead/prospect/task and the expected messages; retry does not duplicate them. Old notifications are individually resolved or safely retried after review. |
| **E03 — Prove money collection** | Reuse `office/proposals.js`, `proposal-checkout/route.js`, payment requests, webhook processing, and reconciliation. Check exact amount/currency, deposit versus full payment, link validity, session linkage, pending/failed/refunded states, and fulfillment linkage. | Isolated test payment matches the intended deal and amount; duplicates/retries do not double-count; unpaid, mismatched, or refunded payments do not become successful paid events. A changed payer email does not orphan a known payment request. |
| **E04 — Prove a deliverable event** | Reuse capacity holds and shared event/client authorities. Validate one supported game package, primary host/backup arrangements, customer details, and the Games handoff. | A synthetic rehearsal goes from inquiry through proposal/payment simulation to a prepared event and customer access, with test artifacts excluded from sales metrics. Real sales-call bookings remain distinct from event reservations. |
| **E05 — Restore the selling inbox** | Connect Gmail ingestion, owner alerts, approved warm-response/proposal delivery, due dates, and daily reporting through existing gates. Resolve open incidents and perform applicable pre-launch certification. | Controlled inbound reply becomes visible with correct intent, owner, and follow-up; reply stops the old cold sequence; opt-out suppresses future marketing; owner confirms mailbox/calendar checks and launch sign-off. |

E02–E04 form the smallest useful vertical slice. Handle real inquiries with Michael's reviewed responses as soon as that slice is verified; do not require the entire social platform or a new autonomous planner to be finished. Restore only the sending permissions needed for the current stage. Retain the intended V6.2 separation: the first real customer journey is a post-launch milestone, never a prerequisite that prevents obtaining the first customer.

## 4. First acquisition campaign

### E06 — One approved offer and one buyer segment

Create a compact campaign brief containing audience/exclusions, supported package and customization, group-size range, approved price/deposit/full-payment rules, service window, booking capacity, proof assets, response expectation, and primary CTA. The primary CTA should be a simple availability/quote request; offer a planning call when needed.

Use authentic show footage or a tested demonstration and only approved customer evidence. Review the sales page against current deliverability: unsupported statistics, obsolete year references, and unverified game/capacity promises should be removed or substantiated. A free game is useful when it helps a buyer evaluate the paid experience; do not make it an extra required step for an organizer ready to book.

Extend the existing campaign-pack generator to accept an owner-approved offer without requiring an external organic signal. Preserve an optional cited buyer signal and prohibit invented urgency/personalization. Reuse tracked links and result reporting.

**Done:** One approved offer produces a reviewed sales page, one short demo asset, personal outreach copy, and follow-up copy. Every asset points to the same functioning inquiry path and supported package.

### E07 — Small, evidence-backed prospect list

Start by reviewing legitimate existing relationships or previous organizers Michael identifies, followed by a fresh list of 20–30 suitable companies. Do not assume historical Games users or players are marketing prospects. Research can proceed without outbound activation; enrichment must stay within approved provider budgets.

For each target retain company/role fit, source URL and date, verified contact status, audience, evidence of timing where available, and a factual reason for contact. A generic good-fit account is allowed if labeled honestly; no timely signal should be invented. Exclude test data, suppressed recipients, and unsupported event requirements. Research candidates, approved prospects, engaged leads, opportunities, and paying clients remain distinct.

**Done:** Michael can inspect a compact list with grounded reasons and approve exact recipients/messages. Research never manufactures lead counts or pipeline value.

### E08 — Founder-led pilot and daily closing queue

After the applicable launch gates pass, activate at most **five individually approved outbound messages per weekday**, including follow-ups within the authoritative send budget. Maintain a company cooldown, stop-on-reply, suppression, and a visible pause control. Verify the current transition RPC enforces those limits before use. Keep Michael on early sales calls; Eddy prepares the account brief and response drafts.

The daily queue should order: genuine new inquiries, positive replies/pricing requests, quotes awaiting a decision, payment problems, then fresh prospecting. Every real opportunity needs an owner, stage, next action, and due date. Use internal response targets consistent with actual staffing; do not promise an unattended 24/7 human response.

**Done:** One actual reply is captured, qualified with evidence, and progressed through an approved quote to a reconciled payment. This is a milestone to pursue, not an outcome software alone can guarantee.

## 5. Thin goal management, learning, and profitable growth

### E09 — Extend campaigns with a commercial goal

Prefer extending `eddie_campaigns` or linking a small goal record to it; keep deals/tasks/payments as their existing authorities. Store campaign owner, audience, offer version, target paid events, target date, budget ceiling, minimum contribution margin, capacity ceiling, status, and review date. Add actionable references to existing tasks and opportunities rather than a second task system.

Suggested operating goal: **one verified paid corporate event, then a repeatable path to three**, within approved capacity and spend. These are proposed targets, not forecasts. Make goal progress evidence-linked, with “unknown/unavailable” distinct from zero. Work can be due because a buyer is waiting, not merely because a score is high.

Eddy may research and prepare drafts under established permissions. Messages, publication, payment/refund actions, and spending follow existing explicit authorities. Expand standing permissions only through a reviewed policy with boundaries, expiry, audit records, and an immediate pause mechanism.

### E10 — Learn from real conversations

Reuse call outcomes, loss reasons, reply taxonomy, audience snapshots, and growth experiments. Capture buyer needs, event dates, budget concerns, objections, competitor mentions, and agreed next steps. A weekly review proposes one change to the audience, offer, message, or sales page, tied to supporting observations.

Use a bounded first review after the first 20–25 delivered pilot messages and their reply windows, or two selling weeks, whichever gives useful evidence. No replies: inspect delivery and targeting first. Replies but no calls/quotes: review message and next-step friction. Quotes but no payments: review scope, trust, availability, price, and checkout. Small samples support qualitative hypotheses; do not declare statistically proven winners or scale from open rates.

### E11 — Add costs and retention to the same operating view

Track cash collected separately from quoted value, deposits, and expected final revenue. Record refunds, payment fees, host compensation, content/customization labor, variable tools, and allocated acquisition expense. Show contribution margin after those costs; report founder hours separately and optionally value them for a fuller economic view. Do not mistake ad ROAS for profit.

Use existing Games event completion, portal, feedback, recap, and rebooking records as authorities. Agree on a minimal handoff containing lead/prospect/deal/client/event IDs, approved scope, payment state, date/timezone, host/capacity state, event completion, feedback, and next booking status. Verify through supported APIs/RPCs rather than creating a competing event lifecycle.

After a completed event, create an owner-reviewed thank-you/feedback action, resolve dissatisfaction first, then request a testimonial/referral where appropriate and schedule the next relevant occasion. Avoid fixed automatic 90-day pitches when the organizer supplied a different planning date. Prevent duplicate contact between Games and Eddy; honor permissions, opt-outs, cancellations, and refunds. Keep testimonial publication permission separate from private feedback.

**Done:** One completed paid event produces correct feedback and follow-up tasks, with a traceable repeat-booking opportunity when appropriate. Existing templates/eligibility rows are implementation foundations, not evidence this complete customer loop is running.

## 6. Execution order and decision gates

| Stage | Focus | Exit condition |
| --- | --- | --- |
| First sprint | E01–E05: deployment reconciliation, inquiry recovery, payments, fulfillment rehearsal, reply handling | A controlled inquiry-to-payment-to-prepared-event rehearsal works; genuine existing inquiries are visible and owned; required operational sign-off is recorded. |
| First selling cycle | E06–E08, plus the minimum E09 goal fields | One clear offer, a reviewed small target list, approved pilot, reliable daily closing queue, evidence-linked outcomes. |
| After initial conversations/payments | E09–E10; improve the bottleneck observed | Decisions are based on genuine buyer feedback and reconciled money; no extra automation is required simply to process the next opportunity. |
| Before first event completion | Minimum E11 fulfillment/feedback tasks | The paid event can be delivered and the customer receives coordinated follow-up. |
| After a validated customer journey | Complete E11, then consider controlled scale | Delivery quality, contribution margin, deliverability, capacity, and the post-launch milestone support expansion; limits rise only through the existing authority. |

A 30-day working cadence is reasonable **after** reconciliation scope is known: first establish and rehearse the revenue path; then operate and review small campaign batches weekly. Event timing, provider access, and buyer response determine when payment occurs. No acquisition-volume or income guarantee is implied.

Defer a general autonomous business manager, AI closing calls, a dashboard redesign, more scraping providers, large social publishing expansion, high-volume cold email, and broad paid ads. Search/content work can continue at a modest pace, but it must not delay replying to interested buyers or repairing payment collection.

## 7. Scorecard and responsibilities

Primary scorecard: genuine inquiries, substantive replies, qualified opportunities, quotes sent, unique paying customers/events, cash collected, refunds, contribution margin, event delivery, and repeat bookings. Supporting metrics: time to first useful reply, overdue next actions, delivery/bounces/complaints, source cost, host utilization, and founder time. A meeting is not a paid event; a prospect is not an engaged lead; a deposit is not full event revenue.

**Engineering/Eddy:** repair and verify the workflow; prepare research, drafts, tasks and evidence; expose errors and stale connections; report blockers without disguising them as zero results.  
**Michael:** choose the offer and allowable economics/capacity, identify legitimate warm relationships, approve external messages and business commitments, take early sales calls, and attest checks requiring real operator observation. Historical inquiries were confirmed fake and removed at the owner's request; they need no review. The first hosted corporate campaign and remaining launch checks are in the [current runbook](../technical/EDDY_HOSTED_CAMPAIGN_LAUNCH.md).  
**Games operations:** confirm supported formats and delivery capacity, own canonical event/host operations, and agree to the commercial handoff and follow-up ownership.

## 8. Verification performed for this plan

- `npm run check`: ESLint completed with one existing image-element warning; JavaScript typecheck passed; **485 tests passed across 75 files**. The final dependency audit could not reach `registry.npmjs.org` because DNS/network access failed, so the combined command did not fully pass.
- `npm run typecheck:edge`: passed.
- `npm run test:edge`: **69 passed, zero failed**.
- Tests validate source behavior in their test environments. They do not certify production schema, live credentials, inbox placement, current Vercel deployment, Stripe account/webhook registration, or the full Games customer journey.
- No browser form was submitted, real email sent, payment attempted, data reclassified, setting enabled, or database migration applied during this audit.

### Main implementation references

- Inquiry capture: `src/app/api/leads/route.js`, `supabase/functions/notify-new-lead/index.ts`.
- Response/closing: `src/lib/server/office/hot-lead.js`, `sales-response.js`, `proposals.js`.
- Payments: `src/app/api/stripe/proposal-checkout/route.js`, `src/app/api/stripe/webhook/route.js`.
- Reporting and commands: `src/lib/server/office/live-records.js`, `eddie.js`, `eddie-lead-search.js`, `launch.js`.
- Campaign reuse: `src/lib/server/office/campaigns.js`, `src/app/office/(private)/campaigns/`.
- Intended launch policy: `docs/technical/architecture/24-Launch-Certification-Policy-v6.2.md`; reconcile against live definitions before use.
- Provider guidance checked: [Supabase changelog](https://supabase.com/changelog.md) and [Stripe Checkout overview](https://docs.stripe.com/payments/checkout/how-checkout-works).
