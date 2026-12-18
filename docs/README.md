# Teamtastic Documentation Index
- [Protected intake publication and exact QA limits](tracking/evidence/2026-11-29-legacy-protected-intake/publication.json) — Website/app releases, direct-write restriction, suppression and scoped cleanup.

Welcome to the central documentation repository for the Teamtastic storefront and sales engine. This directory is organized to facilitate project planning, status tracking, technical architecture audits, and AI agent alignment.

## Directory Structure

The documentation is divided into five logical sections:

```
docs/
├── planning/       # Business & marketing operations, ad campaigns, and strategy
├── technical/      # Architecture overview, code design, and subsystem detail maps
├── tracking/       # Testing reports, event metrics, and code review histories
├── governance/     # Repository guidelines, coding standards, and AI agent rules
└── archive/        # Deprecated or historical plans kept for audit purposes
```

---

- [December 17 reporting/Gmail local repair review](tracking/evidence/2026-12-17-reporting-gmail-recovery/README.md) — saved Ads denial, recovered Gmail polling, local fixes/tests and explicit publication limits.
- [Proposed historical Gmail recovery note](tracking/evidence/2026-12-17-reporting-gmail-recovery/PROPOSED_RECOVERY_NOTE.md) — review only; no incident/task update applied.

- [Reporting/Gmail function-lock repair](tracking/evidence/2026-12-17-reporting-function-lock-repair/README.md) — resolves the local frozen entrypoint blocker without changing existing pins or bypassing integrity; unpublished.

- [Reporting/Gmail publication review](tracking/evidence/2026-12-17-reporting-publication-review/REVIEW.md) — exact three-worker bundles, preserved live auth, tests and a separately scoped Google-only diagnostic/audit receipt; no publication authorized.

- [Published reporting/Gmail release and single Ads diagnostic](tracking/evidence/2026-12-17-reporting-gmail-publication/README.md) — three deployed workers, CUSTOMER_NOT_ENABLED account blocker, natural Gmail poll, unchanged incident/task and controls.

- [Google Ads account-status review](tracking/evidence/2026-12-17-google-ads-account-status/README.md) — exact cancellation notice, separate two-step gate, unchanged restrictions; local read-only assessment.

- [Google Ads owner-reactivation readback](tracking/evidence/2026-12-17-google-ads-reactivation/README.md) — exact account active in UI; API/report retest pending, no extra diagnostic or writes.

- [Post-reactivation Google Ads account-read PASS](tracking/evidence/2026-12-17-google-ads-reactivation-diagnostic/README.md) — single approved diagnostic and audit receipt, unchanged controls/incident/task; campaign reporting still pending.

- [Current read-only Google campaign and cost review](tracking/evidence/2026-12-17-google-ads-campaign-report/README.md) — browser report checked, live ROI succeeds; empty ledgers and stale Eddy import keep M19/M20 Partial.

- [Google-only import local repair and publication review](tracking/evidence/2026-12-17-google-only-report-import/README.md) — isolated selector/receipt tests pass; fresh live import and actual attribution remain pending.

- [Published Google-only worker and fresh saved report](tracking/evidence/2026-12-17-google-only-import-publication/README.md) — one successful isolated import, other reports/Gmail controls unchanged; actual positive attribution still unverified.

- [Read-only campaign, budget and attribution review](tracking/evidence/2026-12-17-campaign-budget-attribution-review/README.md) — missing actual tracking/cost setup; confirmed unresolved all-page default mismatch; no source/production change.

- [Tested local landing-page cost matching fix](tracking/evidence/2026-12-17-cost-page-matching-fix/README.md) — required exact path and server validation, 1,586 Website tests/types/lint/build PASS; publication withheld.

- [Published exact-page cost entry and live verification](tracking/evidence/2026-12-17-cost-page-publication/README.md) — narrow Website release, invalid all rejected with no cost writes; historical query-page matching remains open.

- [Tested local historical tracking-query matching](tracking/evidence/2026-12-17-historical-query-matching/README.md) — original-preserving read-time page keys, 103 SQL assertions and 1,587 Website tests/types/lint/build PASS; publication withheld.

- [Historical query-string matching publication and live verification](tracking/evidence/2026-12-17-historical-query-publication/README.md) — approved migration/UI release, preserved originals/controls/Gmail; actual ROI still Partial.

- [Actual campaign cost/outcome review](tracking/evidence/2026-12-17-actual-cost-outcome-review/README.md) — owner confirms no paid campaign; recorded outcomes reconcile; actual positive paid ROI deferred.

- [Owner-only saved-contact beta walkthrough](tracking/evidence/2026-12-17-owner-only-beta/README.md) — three saved contacts, My work and unsaved previews verified; protected records/tasks unchanged.

- [Owner acceptance: limited draft-only beta](tracking/evidence/2026-12-17-draft-only-beta-acceptance/README.md) — Alina/Ngoc suitability and exact previews accepted; tasks open, no outreach/integration approval.

- [Proposed conversation-aware draft-only beta test plan](tracking/evidence/2026-12-17-conversation-aware-beta-plan/PLAN.md) —22 fictional cases, dependencies and acceptance gates; review only, no implementation or activation.

- [Local conversation-aware fictional beta results](tracking/evidence/2026-12-17-conversation-aware-beta-run/README.md) —22 scenario groups PASS, full regressions/types/lint/build verified; no production integration or activation.

- [Accepted local conversation-aware beta](tracking/evidence/2026-12-17-conversation-aware-beta-acceptance/README.md) — owner accepts22 local cases and evidence; no production integration or activation approval.

## Document Registry

| Section | Document | Purpose & Scope | Status |
| :--- | :--- | :--- | :--- |
| **Planning** | [EDDY_LEADS_CUSTOMER_ACQUISITION_PLAN.md](planning/EDDY_LEADS_CUSTOMER_ACQUISITION_PLAN.md) | November 21 live/repository audit and prioritized inquiry-to-payment, first-customer, and repeat-business implementation plan. Governs current customer-acquisition execution order. | Active |
| | [GROWTH_ENGINE_PLAN.md](planning/GROWTH_ENGINE_PLAN.md) | Supporting SEO/content strategy; sequencing follows the Eddy Leads customer-acquisition plan. | Supporting |
| | [website_strategy.md](planning/website_strategy.md) | Initial website positioning and feature roadmap. | Active |
| | [LEAD_FUNNEL_OPERATIONS.md](planning/LEAD_FUNNEL_OPERATIONS.md) | Lead capture flow configurations, secrets, and manual checks. | Active |
| | [ORGANIC_INTENT_RADAR_OPERATIONS.md](planning/ORGANIC_INTENT_RADAR_OPERATIONS.md) | Search intent optimization and marketing radar strategy. | Active |
| | [AD_CREATIVE_WEEK3.md](planning/AD_CREATIVE_WEEK3.md) | Marketing ad creative review and outreach copy. | Active |
| | [TEAMTASTIC_OUTREACH_VOICE.md](planning/TEAMTASTIC_OUTREACH_VOICE.md) | Cold outreach messaging standards and voice guidelines. | Active |
| | [TEAMTASTIC_BRAND_CONFIGURATION.md](planning/TEAMTASTIC_BRAND_CONFIGURATION.md) | Owner-approved brand wording, contextual hooks, centrally editable channel guidance and draft-only operating boundaries. | Active |
| **Tracking** | [EDDY_CURRENT_READINESS_2026-11-29.md](tracking/EDDY_CURRENT_READINESS_2026-11-29.md) | Current Step1–5 evidence, security triage, remaining limits and sign-off scope. | Active |
| **Tracking** | [EDDY_GIT_SYNC_2026-11-27.md](tracking/EDDY_GIT_SYNC_2026-11-27.md) | Website/main/live source reconciliation, preserved unpublished work and regression evidence. | Active |
| **Technical** | [ARCHITECTURE.md](technical/ARCHITECTURE.md) | Repository-wide engineering conventions and runtime boundaries. | Active |
| | [EDDY_MODULE_INVENTORY.md](technical/EDDY_MODULE_INVENTORY.md) | Plain-English inventory of 50 business functions, assessment boundaries and source evidence. | Active |
| | [EDDY_MODULE_MAP.json](technical/EDDY_MODULE_MAP.json) | Machine-readable module IDs, verified source anchors and Website entrypoint ownership coverage. | Active |
| | [EDDY_INQUIRY_RECOVERY.md](technical/EDDY_INQUIRY_RECOVERY.md) | Deployed E01–E05 repair evidence, inquiry delivery, payment/handoff simulations, reply controls, remaining launch gates and rollback notes. | Active |
| | [EDDY_HOSTED_CAMPAIGN_LAUNCH.md](technical/EDDY_HOSTED_CAMPAIGN_LAUNCH.md) | Hosted corporate pilot, deployed controls, observation window and activation steps. | Active |
| | [design.md](technical/design.md) | Storefront system design and user experience specification. | Active |
| | [00-Overview-v3.md](technical/architecture/00-Overview-v3.md) | **Core Subsystems Overview** - Storefront vs. CRM & Outbound Sales Engine. | Active |
| | [01-Marketing-Site.md](technical/architecture/01-Marketing-Site.md) | Next.js routes, layouts, and public page configurations. | Active |
| | [02-Game-Catalog.md](technical/architecture/02-Game-Catalog.md) | Structured game data, catalog pages, and recommendation logic. | Active |
| | [03-Lead-Funnel.md](technical/architecture/03-Lead-Funnel.md) | Quiz, demo, concierge lead capture flows and rate-limiting. | Active |
| | [04-Backend-Services.md](technical/architecture/04-Backend-Services.md) | Supabase schemas, triggers, and Resend edge function details. | Active |
| | [05-Analytics.md](technical/architecture/05-Analytics.md) | PostHog setup, event taxonomy, and GDPR analytics compliance. | Active |
| | [06-Payments-and-Booking.md](technical/architecture/06-Payments-and-Booking.md) | Stripe payment integration config (superseded by native booking). | Historical |
| | [11-Booking-System.md](technical/architecture/11-Booking-System.md) | Native event booking holding/rescheduling slots with Google/Zoom. | Active |
| | [12-Private-Sales-Office.md](technical/architecture/12-Private-Sales-Office.md) | Internal sales CRM (/office) authentication, deals, and proposals. | Active |
| | [13-Outbound-Automation-Pipeline.md](technical/architecture/13-Outbound-Automation-Pipeline.md) | Apollo prospecting, scraping, scoring, and cold outreach pipelines. | Active |
| | [14-Lifecycle-Emails-and-Deliverability.md](technical/architecture/14-Lifecycle-Emails-and-Deliverability.md) | Nurture drips, email delivery caps, Resend webhooks, and safety nets. | Active |
| | [15-Database-Schema-Map.md](technical/architecture/15-Database-Schema-Map.md) | Detailed schema maps, orphaned tables, and `system_config` flags. | Active |
| | [16-Payments-and-Stripe.md](technical/architecture/16-Payments-and-Stripe.md) | Flat Stripe deposit link validation and payment mismatch details. | Active |
| | [17-Analytics-and-Consent.md](technical/architecture/17-Analytics-and-Consent.md) | PostHog reverse-proxy setups and client-side cookie permissions. | Active |
| | [18-Security-Auth-and-Rate-Limiting.md](technical/architecture/18-Security-Auth-and-Rate-Limiting.md) | Turnstile defense, booking capability tokens, and CRM route security. | Active |
| | [19-Gaps-Unfinished-Wiring-and-Standards.md](technical/architecture/19-Gaps-Unfinished-Wiring-and-Coding-Standards.md) | Ranked gap analysis across all storefront and CRM components. | Active |
| | [20-Remaining-Work-Implementation-Plan.md](technical/architecture/20-Remaining-Work-Implementation-Plan.md) | Active clean-launch checklist for separating synthetic data, completing certification, and starting the first real outbound pilot. | Active |
| | [21-Teamtastic-Games-Handoff.md](technical/architecture/21-Teamtastic-Games-Handoff.md) | Product handoff and external `teamtastic.games` interaction rules. | Active |
| | [22-Website-and-Sales-Engine-Architecture-Assessment-v6.md](technical/architecture/22-Website-and-Sales-Engine-Architecture-Assessment-v6.md) | V6 launch assessment, ratings, blockers, AI lead-generation coverage, roadmap, and complete open-task ledger. | Active |
| | [23-Website-and-Sales-Engine-Reassessment-v6.1.md](technical/architecture/23-Website-and-Sales-Engine-Reassessment-v6.1.md) | August 24 V6.1 production reassessment, completed work, remaining blockers, human approvals, and activation status. | Active |
| | [24-Launch-Certification-Policy-v6.2.md](technical/architecture/24-Launch-Certification-Policy-v6.2.md) | August 25 V6.2 certification policy: pre-launch vs post-launch split, research_seed class, sales lifecycle, post-launch customer-journey milestone, controlled-scale gating. | Active |
| | [25-Eddie-Sales-Workspace.md](technical/architecture/25-Eddie-Sales-Workspace.md) | Five additive Eddie campaign, event evidence, personalized outreach, pipeline, and revenue/cost features; approval controls and rollout requirements. | Active |
| **Tracking** | [EDDY_MODULE_ASSESSMENT.md](tracking/EDDY_MODULE_ASSESSMENT.md) | November 22 results for all 50 Eddy modules, prioritised live repairs, verification and remaining journey checks. | Active |
| | [EDDY_MODULE_ASSESSMENT.json](tracking/EDDY_MODULE_ASSESSMENT.json) | Structured module outcomes, test summaries and sanitised live evidence. | Active |
| | [TEST_COVERAGE.md](tracking/TEST_COVERAGE.md) | Unit test metrics, test runners, and script execution paths. | Active |
| | [posthog-setup-report.md](tracking/posthog-setup-report.md) | Funnel tracking stats and analytics board link references. | Active |
| | [CODE_REVIEW_PLAN_V2.md](tracking/reviews/CODE_REVIEW_PLAN_V2.md) | Current code review structure and audit standards. | Active |
| | [CODE_REVIEW_PROMPT.md](tracking/reviews/CODE_REVIEW_PROMPT.md) | Standardized instruction prompt template for performing reviews. | Active |
| **Governance**| [AGENTS.md](governance/AGENTS.md) | **Master Governance Policy** for AI code contributions. | Active |
| | [claude.md](governance/claude.md) | Claude-specific developer rules, coding standards, and tooling. | Active |
| | [gemini.md](governance/gemini.md) | Gemini-specific execution tips, subagents, and schedule tools. | Active |
| **Archive** | [00-Overview.md](archive/00-Overview.md) | Outdated high-level storefront summary. | Superseded |
| | [07-Gaps-and-Unfinished-Wiring.md](archive/07-Gaps-and-Unfinished-Wiring.md) | Legacy gap analysis prior to outbound CRM buildout. | Superseded |
| | [08-Modernization-Design.md](archive/08-Modernization-Design.md) | Historical storefront design modernization roadmap. | Superseded |
| | [09-Modernization-Implementation-Plan.md](archive/09-Modernization-Implementation-Plan.md) | Original release gates and storefront phase plan. | Superseded |
| | [CODE_REVIEW_PLAN.md](archive/CODE_REVIEW_PLAN.md) | Older code review framework before V2 upgrade. | Superseded |

---

## Maintenance Guidelines

- **Always Update**: If a code change modifies database schemas, route configurations, API behaviors, or environment variables, the corresponding document **must** be updated immediately.
- **Archive Wisely**: Do not delete old documentation if it has historical reference value. Instead, move it to `docs/archive/` and update its status in this README registry to `Superseded`.
- **Register New Files**: When adding a new documentation file, add a corresponding entry to this registry table.
