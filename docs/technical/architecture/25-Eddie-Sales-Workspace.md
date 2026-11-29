# Eddie sales workspace

Implemented November 21, 2026 as additive extensions to the existing campaign packs and corporate campaign launch controls. Deployment requires `20261121205611_eddie_sales_workspace.sql` after the corporate campaign migrations, followed by the application and affected Edge Function releases. Production release and verification are recorded below.

## Existing workflows retained

- `eddie_campaigns` remains the campaign record; campaigns prepared in chat start paused and unapproved. Generate assets in `/office/campaigns`, review them, then separately start research.
- Research activation and pausing call the existing `set_campaign_research` RPC. One campaign can research at a time. The existing weekday schedule, provider checks, enrichment caps, master switch, and launch clearance remain authoritative.
- Apollo candidates and enriched research contacts do not become interested leads. Approval to contact a verified business prospect is distinct from inbound interest.
- Personalized outreach enters `outreach_drafts` in `review`. The existing `review_campaign_outreach` RPC handles exact-message approval and prospect classification. Existing sender reservations, suppression, reply/booking stops, business identity/address requirements, and sending caps remain in force.
- The storefront, booking endpoints, payment webhooks, refunds, and delivery contracts are not rewritten.

## Five additions

| Addition | Implementation |
| --- | --- |
| Campaign setup through Eddie | Signed `create_sales_campaign`, `configure_sales_campaign`, `start_sales_campaign_research`, `pause_sales_campaign_research`, and `draft_campaign_outreach` actions. Complete targeting, company exclusions, goal, research cap, and explicit enrichment allowance. Paid enrichment defaults to zero for chat-created campaigns. |
| Event evidence | Existing `signals` gains intent/event categories and owner review fields. Public news can identify offsites, onboarding, employee appreciation, holiday events, and team activities. Automatic headlines are company activity awaiting review, never proof of purchasing intent. Owners can record a checked source and company match in the campaign workspace. |
| Personalized outreach | Existing AI Gateway and approved voice library produce structured drafts with evidence IDs. Only current, owner-reviewed, company-matched evidence can support personalization. Seasonal signals are excluded; fit-only drafts explicitly lack buying evidence. The configured business identity/address and opt-out are appended. |
| Prospect-to-booking visibility | `eddie_campaign_pipeline` is a server-only invoker view over the existing prospect, task, signal, draft, proposal and payment records. The campaign page shows up to 100 contacts, prioritizing reviewed event evidence, with history links and next actions. Summary counts cover the full campaign, not just this sample. |
| Revenue/cost reporting | Existing `/office/roi` gains lifetime sales-campaign results. Campaign detail shows enrichment attempts, replies, qualified opportunities, inquiries, calls, distinct paid inquiries, USD receipts net of recorded refunds, and recorded actual costs. |

## Evidence and concurrency rules

Settings require a paused campaign and the exact `settings_version`. Chat confirmations additionally bind a campaign fingerprint; edits or activation changes invalidate stale confirmations. No search or sending authority is granted by saving settings.

Source evidence needs HTTPS, a company match confirmed by the owner, observation and expiry dates, and a supporting excerpt. Evidence older than 90 days, expired evidence, future observations, unreviewed news, and seasonal timing cannot support the AI personalizer. Enter evidence timestamps in Eastern time; the existing booking time-zone helper converts them to UTC.

The draft save RPC serializes per prospect, rechecks campaign version, verified work email, suppression, inbound replies, bookings, and existing approved/sending/sent drafts. It can replace pending unapproved drafts with a new review draft. Exact retries return the existing review draft. A trigger rechecks exclusions and evidence at approval/sending. This protects the interval between generation and review.

Research contacts are intentionally hidden from the main production customer queue. Campaign-level outreach review exposes their pending drafts without changing the customer queue's production-only filter. The main queue also displays supporting evidence for drafts it already contains.

Company exclusions are checked at discovery when a domain is available, again after enrichment reveals a domain, and at approval/sending. A lookup may still consume enrichment credit when the excluded domain was unavailable during discovery.

## Attribution and limitations

A tracked inquiry's existing `utm_campaign` wins. Prospect campaign metadata is a fallback only when no tracked campaign exists. There is no automatic reassignment of existing contacts to a new campaign, and no inferred identity for anonymous visitors. Existing classifications exclude synthetic/nonproduction inquiries.

Paid outcomes use recorded live, matched hosted-event payments and the existing refund ledger. Revenue covers USD only; paid-booking counts represent distinct attributed inquiries with a remaining payment, including deposits. Proposal amounts and a deal marked won alone are not collected revenue. The pipeline's paid stage also requires a recorded payment.

Costs are owner-recorded actuals for enrichment, AI, email, or other expenses. Invoice/reference, category, date and campaign deduplicate repeat submissions. Enrichment attempt counts do not imply a known dollar price. Missing cost records display as unknown; recorded costs may be incomplete. These lifetime results are separate from the existing date-filtered advertising report. This release does not add automated invoice imports, a new lead-data vendor, automated LinkedIn outreach, or a new per-campaign sequence editor; the approved existing sequence remains in use.

## Access and verification

The new cost table has RLS and no grants for browser roles. The view uses `security_invoker`; RPCs are invoker functions with empty search paths and server-only grants. All form actions authorize the Office user before privileged access. New Eddie context is optional, so a missing workspace does not disable existing sales answers.

- `src/lib/server/office/sales-workspace.test.js`: settings, evidence rejection, signed-action drift, research control reuse, AI evidence-ID validation, unavailable reporting.
- Campaign component tests: reporting failures, unknown cost handling, fit-only evidence, and no redrafting approved/contacted/suppressed prospects.
- `supabase/tests/event-signals-test.ts` and campaign research tests: event classification, company-name matching, industry targeting and exclusions.
- `supabase/tests/eddie-sales-workspace.sql`: rollback-only settings, evidence expiry, draft review, duplicate costs, classification separation, partial/full refund reporting, browser-role permissions, and action receipt compatibility.

The migration has been rehearsed against the linked Website schema in transactions ending in rollback. No fixture records, outbound messages, or activation changes should persist from those checks. Deploy the migration before the application and event collector; verify the workspace RPC as `service_role` and rerun the rollback-only SQL test after deployment. Existing campaigns remain paused/active exactly as previously configured; this migration does not change feature flags or cron jobs.

Validation on November 21: 506 Vitest tests and 87 Deno tests passed; application and Edge types passed. ESLint has one pre-existing image warning. The production Webpack build passed; default Turbopack could not bind its worker port in this environment. The dependency audit remains failing on existing dependencies (46 advisories, including 34 high); this implementation adds no packages. The migration/reporting fixtures were verified under rollback, including net revenue after partial/full refunds. This was the pre-release verification; production status is recorded below.

## Production release — November 21, 2026

The owner authorized deployment of all five additions and explicitly required outreach to remain off pending approval.

- Verified that the existing production migration `20261121205611_eddie_sales_workspace` exactly matches the source migration (ignoring comments/whitespace). It was already applied during the hosted campaign release, so it was not applied twice.
- Completed the application release from the prior production source snapshot with only the 11 Eddie feature files overlaid, plus the existing shared build dependencies. Unrelated dirty workspace changes were not published. Production deployment: `dpl_Hy8wZGA3D5p6PwS456Go6DjoqoHx` (`teamtastic-website-jx7frn66x-accendo.vercel.app`). Prior production rollback target: `dpl_FDqzkg9LepZaPmu3hrsSTEx2hpoa`.
- Deployed `collect-phase3-signals` version 35 with the new event-signal classifier and existing webhook authentication. The deployed discovery, enrichment, campaign drafting, sender and follow-up entry points already exactly matched current source and were retained.
- Explicitly held `prospecting_enabled=false`, `outbound_mode='off'`, `sequence_followups_enabled=false`. Disabled `send-approved-outreach` and `draft-sequence-followups` cron jobs. Both schedules must stay disabled until the owner explicitly authorizes outreach; only then restore the existing launch/approval flow and these schedules. Genuine inquiry capture, reply ingestion, booking, payment and customer communications remain on their existing controls.
- The production claim function returned no outreach, and `reserve_email_send('prospecting', ...)` returned `allowed=false`, `reason=prospecting_disabled`. No prospecting provider request was made by this release.
- Production SQL rehearsals passed under rollback: sales workspace, inquiry sync, Gmail reply controls, corporate campaign launch, payment recovery and nurture stop conditions. No QA company records remained afterward.
- Public home, team-building, booking and booking-config endpoints returned 200. Unauthenticated Eddie and event-worker POSTs returned 401. Production health advisors were clear. The new cost table's no-policy INFO is intentional: RLS is enabled and browser grants are revoked; only server service-role access is allowed.
- Signed-in Chrome verified the campaign settings, launch checks, event evidence, pipeline and costs sections and the added lifetime ROI report beside the existing report. Eddie prepared a paused campaign action for confirmation without executing it; that verification action was canceled. This test exposed and corrected campaign naming: the tool now carries the exact owner-selected name separately from the audience description.

The release does not approve campaign assets, activate research, bypass launch certification, send outreach, fabricate customer interest, or transact a payment. Integration payment/refund fixtures run inside rollback-only transactions; they are not real provider charges or a substitute for the existing pending Stripe sandbox attestation.

Final promotion was verified against `www.teamtastic.events`: deployment `dpl_Hy8wZGA3D5p6PwS456Go6DjoqoHx` is READY. A second live Eddie preparation test displayed the exact name **Verification Only**, five candidates and zero enrichment in the signed confirmation. It was canceled without saving; the existing campaign stayed Off. Final production checks found `prospecting_enabled=false`, `outbound_mode=off`, `sequence_followups_enabled=false`, both cold jobs disabled, and zero outbound prospecting messages since the deployment hold. No new verification campaign persisted. The final exact-name correction passed 21 focused tests and the application type check before its successful Vercel build.

## First remote HR campaign batch — November 21, 2026

Owner-authorized research and draft preparation is complete in [the remote HR pilot](https://www.teamtastic.events/office/campaigns?id=2db3bb98-3d4d-4156-bd22-5d0b639bae37). Five candidate lookups yielded four verified work-email contacts across two remote employers and four personalized review-only emails. Company work-model evidence and professional-fit sources are attached; they do not establish buying intent. The three Customer.io contacts are ranked as alternatives; the Help Scout People leader is the second-company primary. One unverified/unsuitable candidate was rejected. Actor/model provenance identifies Codex for the rewritten drafts.

All four messages were verified visible with their subject, body, source evidence, opt-out and business address in the production campaign review UI. Their status is `review`, with zero approved/sending/sent messages. Sourcing/enrichment and all cold-outreach controls remain off, and all four prospects retain `research_seed` classification. This completes the requested small batch without asserting that prospect research is a qualified inbound lead. Monetary cost is not inferred from lookup count.


### November 28, 2026: unpublished review/history outcome repair

On the preserved Website branch, campaign outreach review now distinguishes the settled review RPC from its separate `agent_log` insert. The audit helper returns `{ recorded: boolean }`; its other callers may continue ignoring that return value. The campaign action handles both a returned database error and a thrown transport error without losing a confirmed review result. The destination page reports “review saved” separately from a history warning, says that this action sent no email, and prevents an instruction to repeat a saved review solely for history recovery. Failed reviews remain failed; no automatic retry, provider send or operating-control change was added. Mocked regressions and full Website tests pass; publication/live owner verification remain pending.


November 28 publication follow-up: the scoped fixes are live on deployment `dpl_A8scXp9BoTekAHb2EcADLQFWtkJW`. Public comparison and owner QA rejection/history proof passed; history-error branches retain automated proof and the warning rendering was checked separately. All QA rows were removed and operating controls stayed unchanged. The retired OAuth helper and other preserved edits were excluded. See the November 28 live evidence in the Git reconciliation report.
