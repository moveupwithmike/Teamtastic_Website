# Eddy: current evidence review and a proposed 10-day beta plan

Eddy already supports a useful owner-led sales workflow: review a saved contact, inspect company details and suitability, see the review task, and produce an approved-style first-contact preview. The owner accepted the limited Alina/Ngoc draft-only beta. The Website and client portal also have substantial recorded test/live evidence.

Eddy is not verified or authorized as an autonomous prospecting, emailing and event-delivery system. A meaningful owner-run draft-only beta in ten days is a reasonable planning target, not a completion guarantee. A real-email sales pilot is a different release requiring explicit permission and relevant safety gates. All existing restrictions remain in force; this plan starts no implementation or activation.

Assessment basis: existing module inventory plus the later owner acceptances, I1/I2/I3 and G1 evidence through local commit dff4980. This is a source/evidence review, not a fresh live end-to-end test. Older Working/Off counts and next-step statements cannot be treated as current blanket readiness. Working means the recorded path passed within its stated scope; OFF is an operating instruction, not proof of broken code. Earlier tests are not relabelled as freshly run.

## The most important distinctions

- **Already owner-accepted:** saved-contact suitability review, task visibility and existing first-contact previews; 22 local fictional conversation scenarios; local I1 interface; local I2 isolated-database integration.
- **Works locally, not integrated live:** the new conversation-context service and drafting/hold rules. I2 has real isolated SQL/HTTP evidence, but no real-contact production integration. Earlier inactive code on main does not imply it is deployed/active.
- **Known live/provider/setup gaps:** GDELT news access blocked/throttled; Reddit commercial approval absent; LinkedIn page identity/URL missing; automatic sandbox callback/browser cases incomplete. These need not block a narrowly defined sales-draft beta.
- **Current security gate:** authenticated can still TRUNCATE public.leads in production. Narrow G1 candidate passed local tests, and the fresh catalog baseline matches it. Owner reports no known clear-all-leads workflow. One installed platform DDL hook, extensions.pgrst_ddl_watch, still needs approved read-only behavior verification. No permission change has been applied. A broader deployed dependency/security audit is not claimed.
- **Gmail distinction:** latest recorded polling is healthy after repair. The historical incident/task remains open by instruction. A healthy polling timestamp alone is not proof that the new reader has complete, current history for each prospect.
- **Advertising distinction:** Google Ads read-only access/import repaired. No paid campaign has run, so positive spend/ROI verification is deferred rather than a calculation failure.
- **Payment distinction:** fake Stripe checkout/refund/webhook evidence exists. Real money and production payment operation are outside this beta; unattended hosted sandbox operation remains partial.

## All 50 modules


| ID / module | Plain-English job | Current evidence-based status | What remains |
| --- | --- | --- | --- |
| M01 Public website and offers | Explains Teamtastic, shows packages and prices, and helps visitors decide what to book. | Works in tested live scope | Public pages and offer copy work. Keep release checks; broader claims are not blanket-certified. |
| M02 Game catalogue, quiz and demo | Shows available games and helps visitors choose an experience. | Website chooser works | Catalogue, quiz and recommendations work; actual gameplay remains excluded. |
| M03 Family and private events | Provides the separate enquiry journey for birthdays, family gatherings and private celebrations. | Works in tested live scope | Private/family enquiry path works; no new enquiry was submitted for this assessment. |
| M04 Inquiry capture and notifications | Saves a visitor’s enquiry, checks the information, sends the initial response, and alerts the business. | Protected intake works | Direct-write bypass repaired; date/deduplication and suppressed QA notices verified. Refresh genuine delivery only under separate permission. |
| M05 Website tracking and consent | Records where visitors come from and what they do, while applying their tracking choices. | Tracking/consent works in tested scope | No demonstrated conversion uplift; campaign attribution needs real campaign evidence. |
| M06 Campaign planning and approval | Defines who a campaign targets, its offer and content, and what must be approved before sending. | Planning/review works; campaigns paused | Approval/history safeguards tested. A real acquisition campaign has not been proven. |
| M07 Finding companies and contacts | Finds possible customers using Apollo and other prospecting paths. | Small manual Apollo capture proven; OFF | Approved small searches/lookups captured suitable contacts; broader or automatic discovery unverified. No new lookup/credits authorized. |
| M08 Filling in contact details | Adds missing company and contact information to prospect records. | Small paid enrichment proven; OFF | Saved company details repaired and real limited-credit lookups verified. Bulk/automatic enrichment unproven. |
| M09 Researching customer needs | Looks for company news and event clues that may explain why someone would need an event. | Live research blocked; OFF | GDELT repeatedly rejected/throttled access. GNews replacement/evaluation is not activated; defer for core beta. |
| M10 Lead scoring and qualification | Ranks leads by fit and interest so the business can prioritise them. | Manual scores and review tasks proven; automatic mode OFF | Fit scores/history/task links verified. Scoring is prioritization, not evidence of buying intent; bulk operation unproven. |
| M11 Finding public buying signals | Looks for public conversations and requests that may become sales opportunities. | Reddit intake OFF; setup unavailable | Commercial approval missing. Fictional/manual signal and draft tests do not prove Reddit retrieval. |
| M12 Warm contacts and reactivation | Finds reasons to reconnect with existing relationships and previously interested contacts. | Warm-queue guards tested; OFF | Suppressed contacts are blocked and duplicate recovery tested. Enabled live reactivation cycle not proven. |
| M13 Understanding the audience | Summarises which types of customer and needs appear most promising. | Backend audience summaries work | Refresh normal owner view before relying on it for beta decisions. |
| M14 Growth ideas and experiments | Suggests marketing improvements, records experiments, and uses results to guide the next action. | Experiment review logic works | No real experiment or business uplift proven; not a beta prerequisite. |
| M15 Search visibility and page checks | Checks search performance and landing pages to find opportunities and broken conversion steps. | Search reporting previously verified | Refresh import freshness; ranking gains are not demonstrated. |
| M16 Brand wording and social drafts | Keeps approved language and tone, and prepares social posts for review. | Approved brand library and previews work; automatic generation OFF | First-contact V2 live previews accepted. Separate follow-up/reply integration and later activation remain bounded; new context-aware paths are local. |
| M17 Social accounts and publishing | Connects social accounts and manages approved posts and publishing outcomes. | Disconnected manual-draft destination only | Exact LinkedIn company-page URL remains missing. Authentication/adapters/public publishing unverified and OFF. |
| M18 Marketing video and media | Prepares media and video production work, including recording, uploads and configured rendering. | Manual video workflow proven | Recording/upload/attachment/playback tested; unattended rendering/public publishing unproven. |
| M19 Advertising and spending controls | Applies approval and spending limits to advertising activity. | Google read-only account/report access repaired; ad writes OFF | 403 resolved after owner reactivation. No real campaign/budget protection verification; no paid campaign has run. |
| M20 Marketing costs and return | Combines campaign activity, costs and revenue to show what marketing produces. | Cost/report matching repaired; real paid ROI unproven | Empty Google report is valid for no paid activity. Need real campaign spend and attributable outcomes later; do not invent ROI. |
| M21 Customer records and sales pipeline | Keeps prospects, companies and deals together and tracks each sale’s stage. | CRM and linked sales records work in tested scope | Inquiry/prospect/deal/proposal/client links and retry guards tested; no autonomous sales cycle proven. |
| M22 Daily work list and overdue actions | Shows what needs attention next and flags leads or tasks that have waited too long. | My work visibility and controlled completion work | Research-review tasks repaired; saved-contact visibility accepted. Keep named tasks unchanged. |
| M23 Talk to Eddy | Lets the owner ask questions and request supported actions through text or spoken conversation. | Text and voice previously passed | No fresh microphone session here; optional refresher, not evidence of a broken module. |
| M24 Sales reply drafts and approval | Prepares a suggested reply and lets the owner review it before an external action. | Existing first-contact previews accepted; sending OFF | Owner accepted Alina/Ngoc suitability and exact drafts. Advanced conversation-aware drafting is locally tested, not hosted real-history integration. |
| M25 Approved prospecting emails | Sends approved cold sales emails when the required campaign and sending controls allow it. | Sender safeguards tested; prospecting OFF | Owned-inbox delivery is not a completed cold campaign. Live sending requires separate authorization and operational safeguards. |
| M26 Incoming Gmail replies | Reads replies, matches them to the right lead or conversation, and updates the sales work. | Latest recorded Gmail polling healthy | v49 poll succeeded after retry repair. Full per-prospect history coverage/freshness for the new reader is not proven; no fresh Gmail access here. |
| M27 Opt-outs and email delivery protection | Stops unwanted marketing and records bounces, complaints and delivery problems. | Suppression/reply-stop protections tested | Keep mandatory on every applicable path. Recovery and cross-campaign operational findings still OPEN. |
| M28 Follow-ups and nurture emails | Prepares or sends later emails when allowed, with separate controls and stop rules for each sequence. | Follow-up timing/stops tested in controlled cases; OFF | No approved live sequence. Local approved wording is not live composer/send activation. |
| M29 Sales appointment booking | Lets someone choose, confirm, change or cancel an appointment and connects it to calendar and meeting services. | Booking/reschedule/cancellation previously exercised | Fresh combined journey used provider mocks; repeat provider mutations/emails only with separate scope. |
| M30 Event availability and capacity | Checks whether delivery capacity is available and manages temporary reservations. | Availability/collision safeguards tested | Concurrent/expired holds tested. Actual staffing/host/game availability is a separate operational check. |
| M31 Quotes and proposals | Builds the customer’s offer with the event, price and payment request. | Proposal logic and controlled linking work; delivery OFF | Need an approved real proposal-delivery exercise before claiming the live sales path fully proven. |
| M32 Payments, refunds and payment status | Creates checkout requests, records payment updates, handles refunds and identifies payment mismatches. | Sandbox fake payment/refund evidence exists; partial | No real money. Permanent automatic hosted sandbox callback and remaining return/browser cases incomplete; Stripe remains simulated for this beta. |
| M33 Turning a sale into a client event | Links the customer and paid deal to the event records needed for delivery. | Simulated sale-to-client handoff works | Retry-safe client/event creation tested; no real paid production or game-delivery cycle certified. |
| M34 Client invitations, sign-in and access | Invites the client into their portal, signs them in and limits access to their own information. | Ordinary client sign-in/access tested | QA sign-in/return/profile safeguards passed. Latest no-email sign-in test does not prove fresh invitation/OTP inbox delivery. |
| M35 Client event details and planning | Shows the client their event, payment status and next steps, and supports booking requests and changes. | Client details/planning work in tested scope | Timezones and next steps tested; payment summaries include rollback/simulated evidence, not real charge proof. |
| M36 Client approval of the experience | Lets the client review and approve the planned event experience. | Client approval/change requests tested | Actual staff launch and event execution excluded. |
| M37 Client branding | Stores the client’s event branding, such as their logo and colours. | Portal branding edits/uploads work | Applying branding inside a running game is unverified and excluded. |
| M38 Attendee lists and access details | Manages attendee names, imports lists, and prepares the links or codes people use to attend. | Portal attendee management works | QA attendee creation/access tested; no actual player/game join proof. |
| M39 Attendee invitations and reminders | Prepares, schedules, sends and records event emails, including cancellation and retry handling. | Invitation/reminder controls tested; sender OFF | Some earlier owned-inbox tests exist; no fresh scheduled delivery cycle in latest journey. Needs separate sender permission. |
| M40 Joining the event and game handoff | Checks the attendee’s entry details and takes them into the correct event or game. | Client entry/link handoff only; partial | Waiting/open-event displays and URLs work. Player join, host execution and running games not assessed here. |
| M41 Post-event results and recaps | Shows event results and score summaries and provides recap and download options. | Client recap and protected entry repaired/tested | Missing/zero/date/load/contrast/link cases have scoped evidence. Not proof of a newly played game producing results. |
| M42 Event feedback | Collects attendee feedback and gives the client a summary of satisfaction. | Feedback collection/summary tested | Controlled QA responses/aggregate and privacy checks passed; not a real post-game production cycle. |
| M43 Repeat bookings and loyalty | Keeps booking history and saved packages and suggests another suitable event. | Repeat booking/saved-package/loyalty logic tested | Controlled request, ownership and safe retries work; not an approved discount or real inventory reservation. |
| M44 Owner dashboards and daily summaries | Shows the business’s current position, recent activity and daily sales briefing. | Office views/daily reports previously verified | Owner confirmed report receipt; refresh ordinary owner screens without changing real tasks. |
| M45 Scheduled jobs and background work | Runs timed work and queued jobs, applying the controls for what is allowed to run. | Permitted reporting schedules observed | Existing internal/read-only jobs have evidence. Does not authorize outbound/ad/social schedules; cron settings stay unchanged. |
| M46 Health checks and incident handling | Finds operational problems, records incidents and supports recovery. | Monitoring/retry repair works; historical incident OPEN | Gmail incident/task remain open by instruction despite later healthy polling. Do not confuse an open incident with a currently failing mailbox. |
| M47 Launch readiness and certification | Checks launch requirements, records evidence and controls when a launch can move forward. | Limited draft-only beta accepted; broader launch not approved | Saved-contact beta and 22 fictional context scenarios accepted. No general autonomous sales certification. |
| M48 Owner sign-in and action permissions | Protects the private sales office and checks who may view information or perform privileged actions. | Scoped Office authorization tests pass; wider review partial | Not a blanket audit of all shared privileged functions. G1 permission still present in production. |
| M49 Data, audit history and retention | Stores shared records, separates test records from real business records, and keeps or removes history under the configured rules. | Scoped audit/cleanup/history protections work | Privacy/retention/anti-resurrection integration deferred. No blanket shared-database security clearance. |
| M50 Hosting and service connections | Provides the running website and worker configuration and connections to services such as email, payments, calendar and the database. | Website/worker hosting works; deployment guard preserved | New I1/I2/G1 work remains local where recorded; code on Git/main is not proof of deployment or activation. No fresh remote-sync check here. |

## What still blocks autonomous outreach

The five original production findings remain OPEN:

1. Sending on the intended business-day schedule.
2. Proving replies belong to the correct email thread.
3. Preventing a send when cancellation races an already running worker.
4. Recovering safely when bounce/suppression processing fails.
5. Enforcing the three-email maximum and stop conditions across campaigns.

The seven Phase2 deferrals also remain OPEN: exact dispatch payload linkage, uncertain handoff, operational cancellation, invalidating pending actions after corrections, privacy erasure/anti-resurrection, retention/erasure release policy and future workflow adapters. They affect different operational scopes; none is silently complete because a preview passed. Privacy/source eligibility and access boundaries matter before exposing new real-history previews, even with sending off.

For real-history conversation-aware beta, still prove verified user identity, explicit account/prospect/source access, trusted mailbox coverage/freshness, missing/truncated/unmatched-history holds, exact originals/approvals and privacy/retention boundaries. Expected local reader objects/functions are not already established as safe deployed equivalents. Do not point the local fixture interface at production or remove its local-only guards.

## Recommended ten-day target

**Target:** a small owner-run, draft-only sales beta. Use existing approved saved contacts read-only, fictional records for destructive/change tests, and the existing live first-contact preview workflow. Keep new conversation-aware history in the fictional/local interface unless separately approved hosted integration actually clears its gates. No new paid provider/enrichment use, outbound, publishing, paid ads or live Stripe.

Freeze new channel/features during this window. Do not make GNews, Reddit, social publishing, paid advertising, automatic nurture, real payments or gameplay a prerequisite for reviewing leads and drafts. This is readiness work, not a promise of new leads, sales or revenue by Day10.

| Day | Proposed work, subject to exact scope approval | Evidence needed to finish |
| --- | --- | --- |
| 1 | Agree on beta outcome and a tiny test set. Use the saved approved contacts read-only plus fictional examples; define owner, stop conditions and one authoritative status checklist. | Written beta scope, contact-data boundaries, pass/fail list; no new provider action implied. |
| 2 | Complete the narrow read-only review of the installed G1 platform hook and final shared-dependency assessment. | Known behavior for REVOKE, documented side effects/limits, exact unchanged candidate or a separately reviewed replacement. |
| 3 | Present G1 application decision. Only with separate exact production approval, apply the one privilege removal and verify read-only. Otherwise retain HOLD; never deploy all of main to do this. | Effective denial and preserved rights, exact receipt, no business records changed. If this fails, no expansion into a new real-data beta. |
| 4 | Review conversation-history identity, source permissions, freshness and privacy readiness. Choose the launch boundary rather than forcing integration. | If all gates are not proven, explicitly defer hosted conversation-aware history and retain existing previews/local fictional context. New adapter implementation requires its own authorization. |
| 5 | Rehearse saved contact -> company details -> suitability -> My work visibility using approved read-only scope; test create/update/duplicate cases with fictional data. | Accurate facts/scores/tasks, no invented intent, no duplicate fictional records, named contacts/tasks unchanged. |
| 6 | Review first-contact introductions and unsent revisions in the approved Teamtastic voice; check subject/signature/fact sources and fresh exact review after edits. | Owner-approved exact candidate examples; unapproved/held candidates cannot become operational approval. No customer email. |
| 7 | Replay stop/uncertainty scenarios with fictional histories: opt-out, decline, reply, bounce, stale/missing history, delivery ambiguity, cross-campaign repetition. | Deterministic holds and no dispatch/scheduling capability. Operational five findings remain blockers to any sending release until their own tests/remediation pass. |
| 8 | Rehearse simulated enquiry-to-client journey: capture, appointment, proposal, simulated payment, portal/planning/attendees, recap, feedback/rebooking. | Correct identity/date/timezone/payment display, safe retries/access denials and cleanup. No live emails, provider bookings, charges or game execution. |
| 9 | Run affected regressions, review security findings relevant to the exact beta, reconcile local/main/deployed versions read-only and prepare rollback/owner instructions. | No unexplained failure; evidence matched to exact source and scope. Guard/crons intact; publishing/merging/deployment only by separate authorization, never automatic in this plan. |
| 10 | Owner walkthrough and explicit limited beta GO/NO-GO. Begin only the agreed existing owner/draft workflow after its gates pass; otherwise continue fictional/local scope. | A clear accepted scope, unresolved exclusions, issue log and stop process. No autonomous outreach, sending or new production integration by implication. |

The ten-day target is realistic because it uses the already accepted core rather than requiring every unfinished module to launch together. G1 or identity/privacy issues can block expansion into new real-data surfaces; they must not be waived to meet a date. Where approval is withheld, the corresponding production step stays blocked and the beta remains within existing accepted/local scope.

## If kickoff means sending real prospect emails

That is a separate proposed milestone, not authorized here. Before it, resolve every applicable operational safety finding; establish exact sender/recipient/payload approval and attribution; test replies, opt-outs, delivery uncertainty and retries; validate domain authentication and applicable provider sender requirements. Then propose a tiny separately approved manual pilot with exact recipients/messages, a hard cap, no automatic follow-up and an immediate stop switch. No send count, credit budget, recipients or date is approved by this report.

Gmail recommends checking sender authentication and supports easy unsubscribe, with additional rules for bulk senders. Verify the applicable requirements against the actual sender configuration before a future pilot; the presence of an email API connection is not inbox-delivery proof. [Google's current sender guidelines](https://support.google.com/a/answer/81126?hl=en). This assessment sends nothing and does not claim fresh DNS/provider verification.

## What is needed from the owner

Confirm whether the ten-day milestone is the recommended draft-only beta or a separately scoped real-email pilot. Confirm one target buyer group and what a useful outcome means (for example, useful approved drafts rather than a promise of bookings). Provide any production/change/provider permission only for an exact reviewable proposal when needed. The LinkedIn public page URL is needed only if that optional destination is included; it need not hold up sales-draft testing.

## Lifecycle and launch boundary

```mermaid
flowchart TD
 A[Website enquiry or approved manual contact] --> B[Capture and verify identity/company]
 B --> C[Fit score and owner review task]
 C --> D[Owner reviews suitability]
 D --> E[Existing first-contact draft preview]
 E --> F[Human review and exact wording decision]
 F --> G[STOP: draft-only beta boundary]
 H[Fictional conversation history] --> I[Locally verified context and hold rules]
 I --> J[Local introduction/revision candidates]
 J --> F
 K[Real conversation-history integration] -. Access, freshness and privacy gates incomplete .-> E
 G -. Separate sending authorization and operational safety tests .-> L[Delivery, incoming replies and stop checks]
 L -. Separate allowed transaction/provider scope .-> M[Appointment and proposal]
 M --> N[Simulated payment]
 N --> O[Client portal and event planning]
 O --> P[Attendees and entry links]
 P --> Q[Game/host execution excluded]
 Q -. Controlled result fixtures only in this assessment .-> R[Client recap, feedback and repeat request]
```

## Source evidence and limitations

- docs/tracking/EDDY_MODULE_ASSESSMENT.json:50-module inventory and dated followups; later acceptance entries supersede older next-step text. Do not report its old aggregate counts as fresh certification.
- docs/tracking/evidence/2026-12-17-draft-only-beta-acceptance/README.md:limited saved-contact/draft acceptance.
- docs/tracking/evidence/2026-12-17-conversation-aware-beta-acceptance/README.md:22-case local fictional acceptance, not hosted activation.
- docs/tracking/evidence/i2-isolated-database-run/README.md:accepted local interface/database evidence; not production identity proof.
- docs/tracking/evidence/i3-read-only-readiness/ASSESSMENT.md plus later metadata/design followups:real-history integration gates and seven/five open items.
- docs/tracking/evidence/g1-production-preflight/README.md and g1-dependency-baseline-review/README.md:tested local package, matching fresh baseline and outstanding platform hook review.

No fresh module-wide runtime tests, Gmail/provider calls, DNS checks, new remote-Git comparison, database reads or production certification were performed for this assessment. Recommendations are a proposed sequence, not new implementation or activation approval. Existing permissions/security evidence is scoped, not a full shared-system audit. Some live proofs are older and should be refreshed only through the approved beta checklist.

All restrictions preserved: Stripe simulated; enrichment, outbound, social publishing, Reddit and ad writes/monitoring off; no scheduler activation; guard/crons unchanged; Ashley/named contacts/tasks and Gmail incident/task unchanged; game/server/host excluded. No push, merge, deployment or activation.
