# Eddy module inventory

Current status: the [consolidated November 22 assessment](../tracking/EDDY_MODULE_ASSESSMENT.md#current-consolidated-assessment--november-22-2026) supersedes the original first-pass table. The module map now uses those current statuses.

Inventory date: November 21, 2026.

Current assessment: [November 22 module results](../tracking/EDDY_MODULE_ASSESSMENT.md). The list below remains the original inventory snapshot; assessment status is maintained in that report.

This is the starting list for the module assessment. A module means one business function; it may use several pages, background workers and database functions. Listing it means an implementation path was found, not that it works or is ready to switch on. At inventory creation, all 50 modules still needed a result; current results are maintained in the linked assessment.

The inventory covers the public website, private sales office, lead and marketing workers, and the client-facing event journey in the separate Games application. The private sales office is different from the event host dashboard. The host dashboard and game engines are outside the current change scope. Their connection to client joining and results remains an integration-test boundary.

The source map is [EDDY_MODULE_MAP.json](EDDY_MODULE_MAP.json). It contains verified source paths and stable module IDs. The IDs are references, not a priority order.

## Plain-English module list

### Public website and enquiries

| ID | Module | What it does |
| --- | --- | --- |
| M01 | Public website and offers | Explains Teamtastic, shows packages and prices, and helps visitors decide what to book. |
| M02 | Game catalogue, quiz and demo | Shows available games and helps visitors choose an experience. |
| M03 | Family and private events | Provides the separate enquiry journey for birthdays, family gatherings and private celebrations. |
| M04 | Inquiry capture and notifications | Saves a visitor’s enquiry, checks the information, sends the initial response, and alerts the business. |
| M05 | Website tracking and consent | Records where visitors come from and what they do, while applying their tracking choices. |

### Finding customers and marketing

| ID | Module | What it does |
| --- | --- | --- |
| M06 | Campaign planning and approval | Defines who a campaign targets, its offer and content, and what must be approved before sending. |
| M07 | Finding companies and contacts | Finds possible customers using Apollo and other prospecting paths. |
| M08 | Filling in contact details | Adds missing company and contact information to prospect records. |
| M09 | Researching customer needs | Looks for company news and event clues that may explain why someone would need an event. |
| M10 | Lead scoring and qualification | Ranks leads by fit and interest so the business can prioritise them. |
| M11 | Finding public buying signals | Looks for public conversations and requests that may become sales opportunities. |
| M12 | Warm contacts and reactivation | Finds reasons to reconnect with existing relationships and previously interested contacts. |
| M13 | Understanding the audience | Summarises which types of customer and needs appear most promising. |
| M14 | Growth ideas and experiments | Suggests marketing improvements, records experiments, and uses results to guide the next action. |
| M15 | Search visibility and page checks | Checks search performance and landing pages to find opportunities and broken conversion steps. |
| M16 | Brand wording and social drafts | Keeps approved language and tone, and prepares social posts for review. |
| M17 | Social accounts and publishing | Connects social accounts and manages approved posts and publishing outcomes. |
| M18 | Marketing video and media | Prepares media and video production work, including recording, uploads and configured rendering. |
| M19 | Advertising and spending controls | Applies approval and spending limits to advertising activity. |
| M20 | Marketing costs and return | Combines campaign activity, costs and revenue to show what marketing produces. |

### Sales and booking

| ID | Module | What it does |
| --- | --- | --- |
| M21 | Customer records and sales pipeline | Keeps prospects, companies and deals together and tracks each sale’s stage. |
| M22 | Daily work list and overdue actions | Shows what needs attention next and flags leads or tasks that have waited too long. |
| M23 | Talk to Eddy | Lets the owner ask questions and request supported actions through text or spoken conversation. |
| M24 | Sales reply drafts and approval | Prepares a suggested reply and lets the owner review it before an external action. |
| M25 | Approved prospecting emails | Sends approved cold sales emails when the required campaign and sending controls allow it. |
| M26 | Incoming Gmail replies | Reads replies, matches them to the right lead or conversation, and updates the sales work. |
| M27 | Opt-outs and email delivery protection | Stops unwanted marketing and records bounces, complaints and delivery problems. |
| M28 | Follow-ups and nurture emails | Prepares or sends later emails when allowed, with separate controls and stop rules for each sequence. |
| M29 | Sales appointment booking | Lets someone choose, confirm, change or cancel an appointment and connects it to calendar and meeting services. |
| M30 | Event availability and capacity | Checks whether delivery capacity is available and manages temporary reservations. |
| M31 | Quotes and proposals | Builds the customer’s offer with the event, price and payment request. |
| M32 | Payments, refunds and payment status | Creates checkout requests, records payment updates, handles refunds and identifies payment mismatches. |
| M33 | Turning a sale into a client event | Links the customer and paid deal to the event records needed for delivery. |

### The client and attendee journey

| ID | Module | What it does |
| --- | --- | --- |
| M34 | Client invitations, sign-in and access | Invites the client into their portal, signs them in and limits access to their own information. |
| M35 | Client event details and planning | Shows the client their event, payment status and next steps, and supports booking requests and changes. |
| M36 | Client approval of the experience | Lets the client review and approve the planned event experience. |
| M37 | Client branding | Stores the client’s event branding, such as their logo and colours. |
| M38 | Attendee lists and access details | Manages attendee names, imports lists, and prepares the links or codes people use to attend. |
| M39 | Attendee invitations and reminders | Prepares, schedules, sends and records event emails, including cancellation and retry handling. |
| M40 | Joining the event and game handoff | Checks the attendee’s entry details and takes them into the correct event or game. |
| M41 | Post-event results and recaps | Shows event results and score summaries and provides recap and download options. |
| M42 | Event feedback | Collects attendee feedback and gives the client a summary of satisfaction. |
| M43 | Repeat bookings and loyalty | Keeps booking history and saved packages and suggests another suitable event. |

### Operations and supporting services

| ID | Module | What it does |
| --- | --- | --- |
| M44 | Owner dashboards and daily summaries | Shows the business’s current position, recent activity and daily sales briefing. |
| M45 | Scheduled jobs and background work | Runs timed work and queued jobs, applying the controls for what is allowed to run. |
| M46 | Health checks and incident handling | Finds operational problems, records incidents and supports recovery. |
| M47 | Launch readiness and certification | Checks launch requirements, records evidence and controls when a launch can move forward. |
| M48 | Owner sign-in and action permissions | Protects the private sales office and checks who may view information or perform privileged actions. |
| M49 | Data, audit history and retention | Stores shared records, separates test records from real business records, and keeps or removes history under the configured rules. |
| M50 | Hosting and service connections | Provides the running website and worker configuration and connections to services such as email, payments, calendar and the database. |

## What the inventory does and does not prove

- Current live controls were read without changing them. Outbound prospecting, approved cold sending, follow-up sequences and nurture remain off. Scheduled jobs can exist while their work is blocked by a switch.
- Inquiry responses, internal notifications, Gmail reply ingestion, daily reporting and booking email switches were enabled at the snapshot. A switch being enabled does not prove delivery succeeds.
- Manual Eddy Apollo search has a separate enabled switch; automated prospect discovery, enrichment, research and scoring switches were off at the snapshot.
- Social planning covers several channels, but the implemented automatic publishing connector is LinkedIn. Other channel names in the interface do not prove an automatic publishing integration exists.
- Video production depends on the configured rendering or recording path. A queued video job is not evidence that a finished video was produced.
- “Brand voice” means approved wording and tone. Spoken Eddy conversation is a separate function.
- The Games deployment also exposes older `handle-new-lead` and `prospect-leads` workers. These are included as additional paths to assess, rather than assumed retired.
- Deployed `clientEventFeedback` and `player-avatar` workers need their source provenance confirmed; matching worker source directories were not found in the inspected Games checkout. They relate to feedback and participant experience.
- Real Stripe sandbox checkout remains deferred by the user. Earlier simulations do not count as a new live checkout test.
- Source files in the Website working tree include existing uncommitted changes. The list does not certify that every file matches production.

## Source evidence

The source map assigns all 87 selected Website entrypoints and office server modules: API `route.js` files, Edge `index.ts` files, and non-test JavaScript modules directly under `src/lib/server/office`. Each has at least one functional owner. This coverage check does not mean every helper, database object, game engine or external provider has been audited.

Representative anchors for every module follow. Website paths are relative to this repository; Games paths point to the inspected local client repair checkout.

- **M01 Public website and offers:** [src/app/page.js](../../src/app/page.js); [src/lib/products.js](../../src/lib/products.js); [src/lib/pricing.js](../../src/lib/pricing.js)
- **M02 Game catalogue, quiz and demo:** [src/components/GamesCatalog.js](../../src/components/GamesCatalog.js); [src/components/GameQuiz.js](../../src/components/GameQuiz.js); [src/components/SoloDemo.js](../../src/components/SoloDemo.js)
- **M03 Family and private events:** [src/components/FamilyOccasionPage.jsx](../../src/components/FamilyOccasionPage.jsx); [src/components/FamilyTriviaStarter.jsx](../../src/components/FamilyTriviaStarter.jsx); [src/lib/family-demand.js](../../src/lib/family-demand.js)
- **M04 Inquiry capture and notifications:** [src/components/CorporateLeadForm.js](../../src/components/CorporateLeadForm.js); [src/app/api/leads/route.js](../../src/app/api/leads/route.js); [supabase/functions/notify-new-lead/index.ts](../../supabase/functions/notify-new-lead/index.ts)
- **M05 Website tracking and consent:** [src/app/api/funnel-events/route.js](../../src/app/api/funnel-events/route.js); [src/components/ConsentBanner.js](../../src/components/ConsentBanner.js); [src/lib/analytics.js](../../src/lib/analytics.js)
- **M06 Campaign planning and approval:** [src/lib/server/office/campaigns.js](../../src/lib/server/office/campaigns.js); [supabase/functions/_shared/campaign.ts](../../supabase/functions/_shared/campaign.ts)
- **M07 Finding companies and contacts:** [src/lib/server/office/eddie-lead-search.js](../../src/lib/server/office/eddie-lead-search.js); [supabase/functions/discover-apollo-candidates/index.ts](../../supabase/functions/discover-apollo-candidates/index.ts); [supabase/functions/test-apollo-connection/index.ts](../../supabase/functions/test-apollo-connection/index.ts)
- **M08 Filling in contact details:** [supabase/functions/process-apollo-enrichment/index.ts](../../supabase/functions/process-apollo-enrichment/index.ts)
- **M09 Researching customer needs:** [supabase/functions/collect-phase3-signals/index.ts](../../supabase/functions/collect-phase3-signals/index.ts); [supabase/functions/_shared/event-signals.ts](../../supabase/functions/_shared/event-signals.ts)
- **M10 Lead scoring and qualification:** [supabase/functions/process-phase3-pipeline/index.ts](../../supabase/functions/process-phase3-pipeline/index.ts); [src/lib/server/office/hot-lead.js](../../src/lib/server/office/hot-lead.js)
- **M11 Finding public buying signals:** [src/lib/server/office/organic.js](../../src/lib/server/office/organic.js); [src/lib/server/office/organic-discovery.js](../../src/lib/server/office/organic-discovery.js); [src/lib/server/organic-intent.js](../../src/lib/server/organic-intent.js)
- **M12 Warm contacts and reactivation:** [src/lib/server/office/relationship-signals.js](../../src/lib/server/office/relationship-signals.js)
- **M13 Understanding the audience:** [src/lib/server/office/intelligence.js](../../src/lib/server/office/intelligence.js)
- **M14 Growth ideas and experiments:** [src/lib/server/office/marketing-recommendations.js](../../src/lib/server/office/marketing-recommendations.js); [src/lib/server/office/growth-actions.js](../../src/lib/server/office/growth-actions.js); [src/lib/server/office/growth-experiments.js](../../src/lib/server/office/growth-experiments.js)
- **M15 Search visibility and page checks:** [src/lib/server/office/search-console.js](../../src/lib/server/office/search-console.js); [src/lib/server/office/search-pages.js](../../src/lib/server/office/search-pages.js); [src/app/api/cron/search-console/route.js](../../src/app/api/cron/search-console/route.js)
- **M16 Brand wording and social drafts:** [src/lib/server/office/social-voice.js](../../src/lib/server/office/social-voice.js); [src/lib/server/office/social-generator.js](../../src/lib/server/office/social-generator.js); [src/lib/server/office/social-desk.js](../../src/lib/server/office/social-desk.js)
- **M17 Social accounts and publishing:** [src/lib/server/office/social-accounts.js](../../src/lib/server/office/social-accounts.js); [src/lib/server/office/social-publish.js](../../src/lib/server/office/social-publish.js); [src/lib/server/office/social-publishers.js](../../src/lib/server/office/social-publishers.js)
- **M18 Marketing video and media:** [src/lib/server/office/video-render.js](../../src/lib/server/office/video-render.js); [src/app/office/(private)/distribution/render-video-recorder.jsx](../../src/app/office/(private)/distribution/render-video-recorder.jsx)
- **M19 Advertising and spending controls:** [src/lib/server/office/advertising-controls.js](../../src/lib/server/office/advertising-controls.js); [supabase/functions/enforce-advertising-safety/index.ts](../../supabase/functions/enforce-advertising-safety/index.ts)
- **M20 Marketing costs and return:** [src/lib/server/office/social-measurement.js](../../src/lib/server/office/social-measurement.js); [supabase/functions/sync-marketing-performance/index.ts](../../supabase/functions/sync-marketing-performance/index.ts); [supabase/functions/_shared/marketing-performance.ts](../../supabase/functions/_shared/marketing-performance.ts)
- **M21 Customer records and sales pipeline:** [src/lib/server/office/sales-workspace.js](../../src/lib/server/office/sales-workspace.js); [src/lib/server/office/deal-events.js](../../src/lib/server/office/deal-events.js)
- **M22 Daily work list and overdue actions:** [src/lib/server/office/action-queue.js](../../src/lib/server/office/action-queue.js); [src/lib/server/office/sla.js](../../src/lib/server/office/sla.js)
- **M23 Talk to Eddy:** [src/lib/server/office/eddie.js](../../src/lib/server/office/eddie.js); [src/lib/server/office/eddie-error.js](../../src/lib/server/office/eddie-error.js); [src/lib/server/office/elevenlabs-speech.js](../../src/lib/server/office/elevenlabs-speech.js)
- **M24 Sales reply drafts and approval:** [src/lib/server/office/sales-response.js](../../src/lib/server/office/sales-response.js); [src/lib/server/office/sales-response-actions.js](../../src/lib/server/office/sales-response-actions.js)
- **M25 Approved prospecting emails:** [src/lib/server/office/outreach.js](../../src/lib/server/office/outreach.js); [supabase/functions/send-approved-outreach/index.ts](../../supabase/functions/send-approved-outreach/index.ts); [supabase/functions/_shared/outreach.ts](../../supabase/functions/_shared/outreach.ts)
- **M26 Incoming Gmail replies:** [supabase/functions/ingest-gmail-replies/index.ts](../../supabase/functions/ingest-gmail-replies/index.ts); [supabase/functions/ingest-gmail-replies/handler.ts](../../supabase/functions/ingest-gmail-replies/handler.ts); [supabase/functions/_shared/gmail-classification.ts](../../supabase/functions/_shared/gmail-classification.ts)
- **M27 Opt-outs and email delivery protection:** [src/lib/server/office/deliverability.js](../../src/lib/server/office/deliverability.js); [src/app/api/resend/webhook/route.js](../../src/app/api/resend/webhook/route.js)
- **M28 Follow-ups and nurture emails:** [supabase/functions/draft-sequence-followups/index.ts](../../supabase/functions/draft-sequence-followups/index.ts); [supabase/functions/send-nurture-emails/index.ts](../../supabase/functions/send-nurture-emails/index.ts); [supabase/functions/_shared/nurture.ts](../../supabase/functions/_shared/nurture.ts)
- **M29 Sales appointment booking:** [src/components/BookingScheduler.js](../../src/components/BookingScheduler.js); [src/components/BookingManage.js](../../src/components/BookingManage.js); [src/app/api/bookings/availability-access/route.js](../../src/app/api/bookings/availability-access/route.js)
- **M30 Event availability and capacity:** [src/lib/server/office/capacity.js](../../src/lib/server/office/capacity.js)
- **M31 Quotes and proposals:** [src/lib/server/office/proposals.js](../../src/lib/server/office/proposals.js); [src/components/client/ClientProposalCard.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientProposalCard.jsx); [src/components/client/createClientDealProposal.js](/private/tmp/eddy-client-portal-repair/src/components/client/createClientDealProposal.js)
- **M32 Payments, refunds and payment status:** [src/app/api/stripe/checkout/route.js](../../src/app/api/stripe/checkout/route.js); [src/app/api/stripe/proposal-checkout/route.js](../../src/app/api/stripe/proposal-checkout/route.js); [src/app/api/stripe/webhook/route.js](../../src/app/api/stripe/webhook/route.js)
- **M33 Turning a sale into a client event:** [src/components/client/leadConversion.js](/private/tmp/eddy-client-portal-repair/src/components/client/leadConversion.js); [src/components/client/eventRequestConversion.js](/private/tmp/eddy-client-portal-repair/src/components/client/eventRequestConversion.js); [supabase/migrations/20261121193017_link_paid_handoffs_to_delivery_events.sql](../../supabase/migrations/20261121193017_link_paid_handoffs_to_delivery_events.sql)
- **M34 Client invitations, sign-in and access:** [src/pages/Login.jsx](/private/tmp/eddy-client-portal-repair/src/pages/Login.jsx); [src/components/client/ClientRouteGuard.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientRouteGuard.jsx); [src/components/client/retryPortalInvitation.js](/private/tmp/eddy-client-portal-repair/src/components/client/retryPortalInvitation.js)
- **M35 Client event details and planning:** [src/pages/ClientPortal.jsx](/private/tmp/eddy-client-portal-repair/src/pages/ClientPortal.jsx); [src/components/client/portalEventDetails.js](/private/tmp/eddy-client-portal-repair/src/components/client/portalEventDetails.js); [src/components/client/ClientPlanningCalendar.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientPlanningCalendar.jsx)
- **M36 Client approval of the experience:** [src/components/client/ClientExperienceApproval.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientExperienceApproval.jsx); [src/components/client/experienceApproval.js](/private/tmp/eddy-client-portal-repair/src/components/client/experienceApproval.js)
- **M37 Client branding:** [src/components/client/ClientBrandingSettings.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientBrandingSettings.jsx)
- **M38 Attendee lists and access details:** [src/components/client/ClientAttendeeManager.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientAttendeeManager.jsx); [src/components/client/attendeeImport.js](/private/tmp/eddy-client-portal-repair/src/components/client/attendeeImport.js)
- **M39 Attendee invitations and reminders:** [src/components/client/ClientCommunications.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientCommunications.jsx); [src/components/client/communicationDrafts.js](/private/tmp/eddy-client-portal-repair/src/components/client/communicationDrafts.js); [supabase/functions/sendScheduledEventEmail/index.ts](/private/tmp/eddy-client-portal-repair/supabase/functions/sendScheduledEventEmail/index.ts)
- **M40 Joining the event and game handoff:** [src/pages/JoinGame.jsx](/private/tmp/eddy-client-portal-repair/src/pages/JoinGame.jsx); [src/lib/playerDestination.js](/private/tmp/eddy-client-portal-repair/src/lib/playerDestination.js); [src/lib/gameplayIdentity.js](/private/tmp/eddy-client-portal-repair/src/lib/gameplayIdentity.js)
- **M41 Post-event results and recaps:** [src/components/client/ClientResultsDashboard.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientResultsDashboard.jsx); [src/components/client/clientResultsAnalytics.js](/private/tmp/eddy-client-portal-repair/src/components/client/clientResultsAnalytics.js); [src/components/client/clientResultsExport.js](/private/tmp/eddy-client-portal-repair/src/components/client/clientResultsExport.js)
- **M42 Event feedback:** [src/components/client/ClientFeedbackInsights.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientFeedbackInsights.jsx); [src/components/client/feedbackInsights.js](/private/tmp/eddy-client-portal-repair/src/components/client/feedbackInsights.js); [src/pages/GameRecap.jsx](/private/tmp/eddy-client-portal-repair/src/pages/GameRecap.jsx)
- **M43 Repeat bookings and loyalty:** [src/components/client/ClientBookingHistory.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientBookingHistory.jsx); [src/components/client/ClientSavedEventPackages.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientSavedEventPackages.jsx); [src/components/client/ClientRecommendations.jsx](/private/tmp/eddy-client-portal-repair/src/components/client/ClientRecommendations.jsx)
- **M44 Owner dashboards and daily summaries:** [src/app/office/(private)/command-center/page.js](../../src/app/office/(private)/command-center/page.js); [src/lib/server/office/activity-feed.js](../../src/lib/server/office/activity-feed.js); [supabase/functions/send-daily-sales-report/index.ts](../../supabase/functions/send-daily-sales-report/index.ts)
- **M45 Scheduled jobs and background work:** [src/lib/server/office/autopilot.js](../../src/lib/server/office/autopilot.js); [src/lib/server/office/cron-windows.js](../../src/lib/server/office/cron-windows.js); [src/app/api/cron/autopilot/route.js](../../src/app/api/cron/autopilot/route.js)
- **M46 Health checks and incident handling:** [src/lib/server/office/incidents.js](../../src/lib/server/office/incidents.js); [src/app/office/(private)/health/page.js](../../src/app/office/(private)/health/page.js)
- **M47 Launch readiness and certification:** [src/lib/server/office/launch.js](../../src/lib/server/office/launch.js); [src/lib/server/office/certification.js](../../src/lib/server/office/certification.js); [supabase/functions/run-email-certification/index.ts](../../supabase/functions/run-email-certification/index.ts)
- **M48 Owner sign-in and action permissions:** [src/lib/server/office-auth.js](../../src/lib/server/office-auth.js); [src/lib/server/office/authentication.js](../../src/lib/server/office/authentication.js); [src/proxy.js](../../src/proxy.js)
- **M49 Data, audit history and retention:** [src/lib/server/office/live-records.js](../../src/lib/server/office/live-records.js); [src/lib/server/office/shared.js](../../src/lib/server/office/shared.js); [src/lib/server/supabase-admin.js](../../src/lib/server/supabase-admin.js)
- **M50 Hosting and service connections:** [src/lib/server/office/configuration.js](../../src/lib/server/office/configuration.js); [supabase/config.toml](../../supabase/config.toml); [supabase/functions/_shared/runtime.ts](../../supabase/functions/_shared/runtime.ts)

## How the assessment will use this list

For each module, record the expected behaviour, the code and settings checked, the test actually performed, the observed result, and what remains unproven. Use these outcomes: **passes**, **fails**, **partly works**, **intentionally off**, or **not yet verified**. An intentionally disabled feature can still have a failing test; record both facts.

Assess the client journey in order: public offer → inquiry and notifications → sales record and reply controls → booking and proposal → payment and handoff → portal access → event details → attendee communications → joining → results and feedback → repeat booking. Check permissions, monitoring and background jobs alongside the step that relies on them. Then assess the remaining acquisition and marketing functions without activating outbound prospecting.

An end-to-end pass requires one traceable test journey across those connections, including failure and retry handling. Separate unit tests and enabled switches alone do not establish an end-to-end pass.
