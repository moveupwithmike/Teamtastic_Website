# Eddy email styles to review next

This is a read-only inventory of Website copy paths and live sequence templates, not a claim that every style has been newly tested. No other wording was changed by PR55. All outbound automation stays off. First-contact length and founder introduction should not be forced onto reminders, receipts or cancellation notices.

| Priority | Email type | What exists / what needs brand guidance |
|---|---|---|
| Done for chat previews | First-contact introduction | PR55: three centrally managed conversational variants, verified identity only, founder signature, one reply CTA. Live Alina/Ngoc intros and alternatives verified. |
| 1 | Separate campaign first-contact drafts | Deterministic campaign composer and evidence-based AI draft path exist separately. They do not automatically inherit the new preview format. Align them with approved guidance before any future outbound beta. Current deterministic wording says “I host Teamtastic,” so clarify founder versus confirmed host. |
| 2 | Follow-up after no reply | Live sequence has approved step2 “Re: A hosted game-show idea…” and step3 “Closing the loop…”; requires approval and operating gates remain off. Define a light reminder and respectful final note, verified prior context, no invented interest or pressure. |
| 3 | Enquiry/availability replies and planning-call invitation | Four Office response styles exist: availability, discovery_call, proposal, deposit_request. Several generic defaults assume a holiday package and label a package “strongest fit.” Update contextual wording, ask only missing questions and avoid implied availability/fit without evidence. |
| 4 | Quote/proposal and payment-next-step drafts | Separate editable proposal default exists with actual package/price/expiry/payment link. Apply warm, clear scope explanation and founder signature; retain factual terms and verified availability. No payment configuration or sending change is authorized by this copy review. |
| 5 | Corporate and family nurture | Three corporate (day1/day3/day7) and three family (day2/day5/day10) templates exist in code. Not brand-approved by today's release. Corporate examples include competitor generalizations, guaranteed-sounding outcomes, “Michael handles the rest,” $200 deposit/locked-date language; family templates assign Michael and use $100 deposits. Review before enabling. Do not assume a quoted deposit confirms a date or assign a host. |
| 6 | Website enquiry acknowledgements | Source-specific confirmations exist for starter Game Show, demo, family concierge/starter, event concierge, holiday enquiries and general recommendations. Starter confirmation recently updated separately; older variants include host/deposit assumptions. Keep receipt-of-enquiry distinct from confirmed booking. |
| 7 | Booking confirmation, rescheduling, cancellation and call reminders | Website transactional templates exist. Use concise, reassuring wording, accurate dates/timezones/join/manage links and appropriate signature. They do not need the 90–150-word sales-email rule. Review copy without sending. |
| To define as explicit brand examples | Reply to interest, pricing questions, not-now replies and wrong-person referrals | There is a context-aware response workflow, but this pass did not find a complete centrally approved style library for each scenario. Define brief, helpful examples with verified history. Opt-out handling should acknowledge and stop marketing, not persuade. |
| Later copy-only pass, within Website ownership | Client welcome/invitation, attendee reminders, post-event thank-you/feedback and repeat-booking/referral invitation | Existing module evidence covers portal and event communications, feedback and repeat booking. Their complete copy was not re-audited in this release. Assess Website-owned wording separately; do not change gameplay/server/Host implementations. |

## Inspected source/evidence

- `src/lib/server/office/eddie-email-preview.js` and `first-contact-preview.js`: published chat preview path.
- `supabase/functions/_shared/campaign.ts`, `process-phase3-pipeline/index.ts`, `src/lib/server/office/sales-workspace.js`: separate campaign draft paths.
- Live `sequences`/`sequence_steps` read: cold-outreach-followups-v1, steps2/3; `draft-sequence-followups/handler.ts`: approved data-driven templates and stop conditions. Sequence metadata “active” does not mean running: prospecting/followup operating switches are false.
- `src/lib/server/office/sales-response.js`, `proposals.js`: Office response/proposal defaults.
- `supabase/functions/_shared/nurture.ts`, `notify-new-lead/handler.ts`: corporate/family nurture and enquiry acknowledgements.
- `src/app/api/bookings/{confirm,reschedule,cancel}/route.js`, `_shared/booking-reminders.ts`: transactional booking copy.
- Assessment modules M38/M39/M42/M43: prior portal/attendee/feedback/repeat-booking evidence only; no new game/Host audit.

Recommended next action: unify separate campaign-first-contact draft wording with these approved rules using offline tests. Then review no-reply follow-ups and enquiry replies. Keep every send/enrichment/publication switch off; brand approval is not outreach approval.
