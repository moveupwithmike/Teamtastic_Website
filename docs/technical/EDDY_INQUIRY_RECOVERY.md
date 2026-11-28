# Eddy inquiry recovery — November 21, 2026

Current campaign preparation, sender/postal setup, deployed controls and the running observation window are recorded in [hosted campaign launch](EDDY_HOSTED_CAMPAIGN_LAUNCH.md). Historical inquiry review and retained-fixture statements below are superseded by the owner-authorized cleanup section; no fake sales records were reintroduced by the launch rehearsals.

## Current status after date, payment, and handoff repair

### Owner-confirmed fake inquiry cleanup — November 21

Michael explicitly confirmed that all historical inquiries were fake and authorized their removal and clearing the queue. This supersedes the earlier requirement to review four historical inquiries or release their delayed confirmations. A bounded, serializable transaction removed the 10 inspected historical inquiry IDs and their linked 9 prospects, 6 deals, 5 past sales-call bookings, 49 tasks, 13 CRM messages and 20 notification-delivery records. Three remaining queue tasks were completed because their linked operational incidents were already resolved. Immutable classification history and a count-only cleanup audit entry remain; unrelated Games events, clients, payments, provider mailboxes and calendars were not modified. No messages were sent.

Preflight guards checked for payments, client/conversion/handoff links, delivery events, capacity holds, future appointments and inquiries outside the selected inventory. The transaction asserted an empty action queue before commit; post-cleanup counts confirmed zero inquiry/prospect/deal/booking/notification records. Future incoming inquiries are not included in this cleanup. Earlier positive intake/provider evidence below describes tests performed before the owner-authorized deletion, not retained live fixture rows.

### E01–E05 continuation: remaining stop condition and current verification

The follow-up implementation pass found the earlier inquiry, payment and Gmail repairs already deployed. It applied `restore_nurture_stop_conditions` (live migration version `20261121200922`; source file `20261121200747_restore_nurture_stop_conditions.sql`). The read-only RPC uses security-invoker permissions, an empty search path and a service-role-only execution grant. It stops on disabled master/nurture switches, deliverability pause, missing/untrusted lead or prospect provenance, opt-out/suppression, reply history, active booking holds/confirmed bookings and qualifying paid hosted-event receipts. Expired holds and unpaid checkouts do not count as bookings/payments.

`supabase/tests/nurture-stop-conditions.sql` passed against the actual database as `service_role`, with fixtures and configuration rolled back. The existing inquiry-sync, payment-recovery, event-delivery and Gmail-reply-control SQL rehearsals were also rerun successfully. The event-delivery rehearsal covers portal authorization, server-side publish/admission/launch/grading/results, feedback and completion; it is not a browser-hosted show or staffing attestation. No emails, provider charges, or lasting rehearsal records were created by these tests.

After that verification, the exact missing-RPC incident was resolved with an incident-history entry and its linked incident task completed. Live inspection found zero open incidents, zero pending/sending/failed deliveries, a healthy mailbox, and four held historical customer confirmations. The four historical inquiries still require Michael's conversation review. Nurture and proposal sending remain off; launch certification is not signed off. The prior simulations-only payment decision remains in effect.

Application tests passed **495/495 across 78 files**; Edge tests passed **81/81**; application and Edge typechecks passed. ESLint has one existing image-element warning. The network-enabled dependency audit found existing advisories, including Next.js 16.3.1. Next.js and matching ESLint configuration were pinned to **16.4.6**; the subsequent audit contains no `next` advisory and no critical findings, but still reports 34 high, 11 moderate and 1 low findings elsewhere. Thus the full audit is not green. This is a targeted framework patch, not a claim of a fully remediated dependency tree.

The framework patch was packaged separately from unrelated workspace edits by overlaying only `package.json` and `package-lock.json` onto the previously verified production source snapshot. Vercel deployment `dpl_CG9LRZhMmXqYBywRq16n9R3KBrR3` reached READY. Before promotion, isolated checks passed: corporate page HTTP 200, malformed inquiry HTTP 400, unsigned Stripe webhook HTTP 400, short payment token HTTP 400. The local production build passed with `npm run build -- --webpack`; local Turbopack was blocked by worker-port permissions after the initial sandbox Google Fonts restriction. Vercel's production build succeeded with its normal build configuration. Root `AGENTS.md` still points to the installed version's bundled docs.

The live corporate page rendered its inquiry form and its secure-verification button became enabled in a browser. No form was submitted in this pass. Console messages observed were from the Cloudflare Turnstile frame; an enabled button is not a claim of a fresh successful inquiry/email delivery. The earlier explicitly approved intake test remains the positive delivery evidence.

The pinned framework update addresses the [Next.js security advisory](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw); [16.4.6 release notes](https://github.com/vercel/next.js/releases/tag/v16.4.6) were checked. Do not describe the full dependency audit as passing: noncritical findings elsewhere remain. For application rollback use the last verified compatible deployment `dpl_EmqfsyLF8rjhoKPs3CggUuUzMWhn`, recognizing that it restores the older vulnerable framework; retain all additive payment/CRM schema and evidence. The stop-condition migration changes no feature flags; reverting it should keep nurture off and must not erase any customer history.

The date fix and payment/handoff changes are deployed on the existing Vercel project. Live date submission and the reviewed-capacity checkout gate passed. Payment, refund, and draft-event handoff rehearsals passed against the shared database in rolled-back transactions. No payment was charged. On November 21, Michael selected **“Continue with simulations for now”** after both saved Stripe CLI test credentials returned `api_key_expired`. A real Stripe sandbox checkout/webhook delivery remains deliberately untested under that instruction.

## Verified live setup

- Public website: https://www.teamtastic.events, hosted on Vercel project `prj_vsJF3D1hmJWwkEpV6Bw3Q0GYhv7g` (`teamtastic-website`, team `accendo`).
- `vercel inspect teamtastic.events --json` resolved to READY production deployment `dpl_6U2nJuS7fKHSEmzr4Bg1SwSyCsEr`, URL `teamtastic-website-p98lw2bmw-accendo.vercel.app`.
- Deployment metadata contains no Git commit SHA. The Git checkout's HEAD is `a78927a`; it must not be represented as the verified deployed source revision. This working tree contains other changes that were present before this repair.
- Vercel configuration contains production Supabase credentials and Turnstile configuration. Sensitive values are not retrievable through the inspected Vercel API; presence alone does not verify their contents. The live browser loaded Turnstile and enabled its submit button.
- The checkout, CLI project reference, database trigger target, and live notification worker use Supabase project `cutcpkegxwhnafrvfbcd` (Teamtastic Games). Preserve the shared Games database; the project named Teamtastic Website is not this checkout's configured database.
- The existing `leads_notify_after_insert` trigger creates two outbox rows and posts to `notify-new-lead` using the Vault-held URL and webhook secret. Both Vault settings are present; their values were not printed.
- Cron job `retry-pending-lead-notifications` is active every five minutes.
- The November 21 `restore_live_sales_records` migration was already live at the start of this repair. The prospect audience column, classification views, CRM links, and seven review tasks already existed.

## Repairs deployed

1. `20261121161946_repair_inquiry_sync_and_notification_review.sql` adds service-role-only, security-invoker RPC `sync_inbound_lead`. CRM linkage and the assigned, dated review task now commit together. Transaction-scoped email and row locks prevent duplicate tasks during overlapping retries. Repeated inquiries reuse the prospect and preserve mixed corporate/private audience history.
2. `notify-new-lead` version **52** checks database errors, verifies authoritative provenance for both the inquiry and the newly synced prospect, and fails closed on classification lookup failure. It respects held deliveries, claims each notification atomically, retains provider idempotency keys, and records provider failure as a retryable HTTP error.
3. Four old customer confirmations were moved to `review_required` with a reason. Their records and existing tasks were retained. They were not emailed to customers.
4. Both `inbound_auto_reply_enabled` and `internal_notifications_enabled` were enabled under the user's repair instruction. An `agent_log` entry records the scope and authority. Prospecting, nurture, Gmail ingestion, and other unrelated selling automation were not enabled.
5. The retry job delivered all four outstanding internal inquiry alerts. Resend GET-email receipts reported `last_event: delivered` for all four at approximately **11:25 a.m. Eastern**. This verifies provider-reported delivery, not whether the owner read the messages or their inbox folder.
6. `20261121162726_reconcile_stalled_inquiry_notifications.sql` preserves the existing retry function's restricted privilege boundary and moves abandoned `sending` claims older than five minutes to `review_required`. It creates one owned reconciliation task, avoiding blind resends after an uncertain provider outcome.

## Verification

- Application tests: **489 passed across 75 files**.
- Edge tests: **76 passed**, including seven new notification-handler integration tests covering concurrent retries, CRM failures, provenance lookup failure, first-time prospect classification, held confirmations, provider failure, and disabled sending.
- Application typecheck and all Edge Function typechecks passed.
- Targeted ESLint and `git diff --check` passed.
- `supabase/tests/inquiry-sync.sql` ran against the live database as `service_role` inside a rolled-back transaction. It verified CRM linkage, one owned/dated task after repeated processing, two outbox rows, same-email reuse, audience merging, and exclusion of synthetic records from production reporting.
- `supabase/tests/stalled-inquiry-notification.sql` passed in a rolled-back live transaction: a stalled claim was held and generated one reconciliation task even after two scheduler calls.
- A persistent synthetic inquiry (`a006f7f1-041d-4dac-a11b-5b477db71011`) exercised the actual insert trigger, authenticated webhook, new worker, CRM RPC, and classification views. It has one linked prospect and one task. Both notifications are `test_suppressed` with zero attempts. The fixture remains as evidence and its review task is completed.
- `anon` and `authenticated` cannot execute `sync_inbound_lead`; `service_role` can. Security advisors were inspected; the new RPC did not add privileged public access. Existing shared-project findings are outside this repair.

## Remaining verification and operational work

- **The public-form-to-customer-email path passed on November 21 at approximately 12:54 p.m. Eastern.** After the owner explicitly approved submission, the browser showed “Your holiday party request is saved.” Submission `5633abcf-7ed7-4d84-bd0f-88960097d3fb` created inquiry `530d63c5-cb40-4076-b35f-6b9ab58d6c59` and isolated prospect `5977e316-3d24-40ff-8033-046c8901910d` for `accendollc+eddy-intake-1121@gmail.com`.
- Resend reported `delivered` for customer confirmation `01a1ff3e-7a1a-75e8-8745-b1ed78e19abb` and internal alert `01a1ff3e-7bba-79ee-b1db-72cfdc2e13c3`. Provider-reported delivery does not establish inbox folder or that the owner read either message.
- Three concurrent authenticated webhook replays returned HTTP 200. Afterwards there was still one inquiry, one prospect, one inbound review task, four distinct scheduled holiday SLA tasks, two outbound messages, and one attempt per notification. The four holiday tasks are separate scheduled next steps, not duplicated review tasks.
- Both records were appended to the classification ledger as `test_qa` and given native synthetic markers. All five test-only tasks were completed. Original `sent` delivery records/provider IDs were preserved. No booking, deposit, or payment was created.
- The first browser date-fill operation did not persist a preferred event date. The subsequent date repair and live verification below resolve this finding.
- `/api/leads` now rejects JSON primitives/arrays/null with a structured 400 response and rejects impossible/reversed dates. This is deployed; a live `null` request returned 400 without creating a lead. Caller-controlled synthetic/delivery overrides remain stripped.
- The four genuine-looking historical inquiries still need Michael's conversation review and personal next action. Production classification follows their inbound provenance; it does not prove commercial authenticity. Do not release their delayed confirmations until that review.
- A `sending` crash requires checking Resend before setting its delivery to `sent` or deliberately releasing it to `pending`; the scheduler creates an owned task. Never automatically resend an uncertain delivery after the provider's idempotency window.
- The missing nurture stop-condition RPC was subsequently restored and verified as described below; nurture remains off. Gmail ingestion has since been restored and verified as described below. Outbound launch certification, a real provider sandbox payment, and complete hosted-game browser delivery remain outside these tests. Payment reconciliation and the Operations handoff have the separate evidence below.

## Date repair and live verification

- `CorporateLeadForm` now snapshots successful native controls with `FormData` at submission, so a committed date is retained even when a native picker/autofill update precedes React's change callback. Its change handler snapshots the target's name/value before the queued state update.
- The intake endpoint checks the complete ISO date against the Gregorian calendar and rejects impossible/truncated dates or an alternate date before the preferred date.
- A component integration test reproduces the original missing-change-event case. Route tests cover invalid dates.
- Live submission `348239bf-342e-41a4-bbe0-855a98bc8c98` created inquiry `bd3000d2-8107-4088-910e-48b6276f9c94`. Both `preferred_event_date` and `context.preferredEventDate` stored **2026-12-17**, with `America/New_York` and `flexible` retained. The browser displayed the saved-request confirmation.
- This reused the isolated owner test prospect. Both notifications were correctly suppressed with zero attempts, and the new inquiry was subsequently marked `test_qa` with a synthetic marker. Test-only tasks were completed.
- Live checkout for that dated inquiry without a reviewed hold returned **409**. No payment request/session was created.

## Payment and Operations handoff repairs

- The production database lacked `stripe_payment_intent_id`, the refund ledger/RPC, and full-payment ledger semantics expected by the Website. Targeted November 21 migrations restore those dependencies and add `reconcile_checkout_payment`, restricted to `service_role`.
- Checkout matching prioritizes the payment request and its linked deal/lead. A changed payer email cannot orphan a known proposal. Request settlement and receipt insertion happen in one transaction before eligibility-sensitive paid-status triggers run.
- Receipt processing serializes by PaymentIntent/session, handles duplicate session deliveries and delayed success, preserves settled contracts, and places extra/mismatched receipts in an owned review task. Full payments retain `full_payment`; deposits retain `deposit`.
- A completed-but-unpaid checkout does not trigger payment alerts or fulfillment. Test/live mode mismatch and invalid signatures are rejected. Unknown products do not become event deposits. Games-owned payment contracts remain with the existing Games receiver.
- Ineligible paid receipts are reported internally for review and do not progress into fulfillment. A lifecycle or alert failure returns a retryable response rather than silently acknowledging unfinished work.
- Proposal checkout fails closed on lookup/capacity/linkage errors, rejects unapproved proposals, reuses open sessions, and rejects expired sessions. A dated public checkout requires an existing reviewed slot for the same local date; time buckets cannot silently bypass capacity review.
- The Website's existing Stripe destination now also subscribes to `checkout.session.async_payment_succeeded` and `checkout.session.async_payment_failed`. Other destinations and the existing webhook API version were preserved.
- Refunds are reconciled by their own object IDs, guarded against stale/duplicate events, aggregated across the deal, and retained even if they arrive before checkout. Full refunds block automatic conversion. Refunds create an owner review task; they do not automatically cancel an Operations-owned event.
- The existing canonical Games functions create/resolve the client and commercial handoff. A new private, authorization-checked trigger propagates an Operations request-to-event conversion into Eddy's commercial handoff and client-conversion event references, while keeping client identity consistent.
- `phase4_lifecycle_enabled` is now on for the verified paid-customer handoff. `phase4_email_enabled`, nurture, and prospecting remain off. Activation and its user authority are recorded in `agent_log`.

## Payment and handoff verification

`supabase/tests/payment-recovery.sql` passed against the actual database with service-role privileges and an isolated authenticated admin context, inside a rolled-back transaction. It verifies:

1. Full proposal payment matched through its deal despite a different payer email.
2. Correct paid request and full-payment ledger entry; duplicates/late unpaid deliveries do not regress or double-count it.
3. A different session cannot overwrite an already-paid request.
4. One canonical client, commercial handoff, and event request; conversion retries reuse the same handoff.
5. No delivery event is fabricated from an unconfirmed requested date.
6. An authorized Operations user can create a **draft** hosted event and finalize the original request; deal, handoff, and client-conversion links all point to that event.
7. A delayed payment stays unpaid until success, then records the settlement timestamp correctly.
8. A refund received before checkout prevents automatic fulfillment.
9. Partial/full/multiple refunds aggregate correctly, and an older pending refund cannot regress settled refund amounts.

The rehearsal does not publish/start an event, assign real staffing, send portal invitations, or exercise a complete game. All temporary payments, clients, requests, and draft events are rolled back. A final query found zero Stripe payment rows, zero QA payment requests, and zero `QA delivery draft` events.

The final application suite passed **494 tests across 77 files**, including the expanded six-test proposal suite and the webhook/signature tests. All **76 Edge tests**, application/Edge typechecks, targeted ESLint, and diff whitespace checks passed. A real Stripe SDK signature test validates the exact raw HTTP body and rejects body tampering. Live API checks rejected invalid forms, unsigned webhooks, short payment tokens, and malformed checkout requests with HTTP 400. These are simulation/database/negative-live checks, not evidence of an actual Stripe charge.

Security checks confirm anonymous/authenticated clients cannot execute checkout reconciliation or read refunds. The advisor's RLS-without-policy INFO on `refunds` is intentional for a service-only ledger. The event-link trigger is private and not directly executable by client/service roles.

## Deployment evidence

The previous production deployment was a manual upload with no Git SHA. Its authenticated source archive was downloaded and extracted into `/private/tmp/eddy-production-repair`, with skill symlinks omitted. Only these six runtime files were overlaid: `CorporateLeadForm.js`, the lead intake route, the three Stripe routes, and `products.js`. Unrelated working-tree changes were preserved and excluded from the deployment. No secret environment files were in the source archive.

Vercel deployments `dpl_8otGBRLCH3ayociGYHrxk66ceiGb` and `dpl_EcCK3v5QKcZqsLAYHYWqhNUubdNK` reached READY; the latter includes the reviewed capacity gate. The final payment-review alert deployment `dpl_4qgchtD7uTVkQPfDro8gvrVkh2go` also reached READY, at `teamtastic-website-byqnkta1e-accendo.vercel.app`. Vercel's build succeeded; the local build attempt was blocked by sandbox access to Google Fonts, not a source compilation error.

## Rollback

For payment/handoff rollback, first disable `phase4_lifecycle_enabled` and stop issuing new checkout links; preserve all payment/refund rows and their evidence. The payment schema is additive and must not be dropped to roll back application code. Restore a known deployment only after comparing its payment contract with the current schema.

For inquiry-worker rollback, first turn off the two inquiry notification flags and record the reason. Preserve inquiry records, held confirmations, outbox/provider IDs, and tasks. Version 51 of `notify-new-lead` was the pre-repair worker; its source matches the original checked-in worker and shared helper files. Restore it only with sending disabled because it does not understand the new held-delivery behavior. Restore the previous retry function definition from migration `202607030001_reliable_lead_capture.sql` if needed. Drop `sync_inbound_lead(uuid)` only after the new worker no longer depends on it. Do not replay historical migrations or reset the shared Games database.


## Gmail reply handling and daily action queue — November 21

The live mailbox is `michael@tryteamtastic.com`, verified using Google's authenticated profile endpoint. `ingest-gmail-replies` version 41 is deployed. Gmail polling is enabled on the existing five-minute cron. The first scan read two messages, inserted one matched calendar RSVP, and skipped one automated message; subsequent polls completed healthy without duplicates. The calendar RSVP verifies ingestion, not new purchase interest. The worker bootstraps the last 30 days, then polls with an overlap; archived mail is included, spam/trash and self-sent mail are excluded. Pagination has a persisted cursor and marks a multi-page scan healthy only when complete.

The missing classification configuration/column and intent constraints were repaired with targeted migrations. Known inbound leads and replies with recorded outbound evidence are captured. Unrelated/warming mail cannot create prospects without thread evidence. Only new reply text is classified; quoted unsubscribe footers are excluded. Out-of-office replies are retained so they also stop cold sequences. Failed message writes leave the mailbox in an error state rather than claiming success.

Every captured reply stops pending/active/paused cold sequences, rejects waiting cold drafts, cancels conditional holiday follow-up tasks, and creates an owned reply-review action. The prospecting send reservation independently blocks recipients with inbound replies. Opt-outs create durable suppression and mark linked leads unsubscribed; suppression blocks both prospecting and nurture sends. Later positive replies cannot erase suppression.

The Office dashboard now shows the daily action queue, due dates, priorities, customer conversation links, and mailbox sync status. Both the dashboard and daily report use the same service-only `get_daily_action_queue()` RPC, restricted to production records. Inquiries/replies rank first, then payment reviews and other due work. The current queue contains 20 open actions. Unavailable queue data is shown as an error rather than a misleading empty queue.

The existing daily-report cron is restored at 12:30 UTC. The report no longer depends on missing marketing/social tables. Report `01a1ffab-5f48-7bde-b486-b51c6733af04` was sent and Resend confirmed `delivered`; this does not establish inbox placement or that it was read. Daily date/idempotency checks prevent repeat sends. The live flags leave **prospecting, sequence follow-ups, and nurture off**; Gmail ingestion and the internal daily report are on.

Verification:

- Application typecheck, Edge typecheck, targeted ESLint, and 495 application tests passed.
- All 79 Edge tests passed before two additional targeted cases were added; all five targeted Gmail tests then passed, including out-of-office and paginated sync.
- `supabase/tests/gmail-reply-controls.sql` passed against the live database as service role in a rolled-back transaction. It verifies normal-reply send rejection, stopped sequences, rejected drafts, cancelled conditional tasks, queue visibility, opt-out blocks for both marketing send types, legacy unsubscribed state, and permanent suppression after a later positive reply. Temporary feature flag changes exist only inside the rolled-back test; no test marketing email was sent.
- Live audit found zero active cold sequences or sendable cold drafts for prospects with captured replies, and zero captured unsubscribe messages missing prospect suppression.
- The final Vercel deployment `dpl_EmqfsyLF8rjhoKPs3CggUuUzMWhn` reached READY. Only the Office page and its new action-queue loader were overlaid on the prior isolated production snapshot, preserving unrelated local changes.

For rollback, disable Gmail ingestion/daily reporting before replacing their workers. Preserve reply history, suppression records, stopped sequences, rejected drafts, and queue actions. Leave prospecting disabled. A real incoming customer reply was not generated for this rehearsal; live Gmail connectivity and matching plus simulated worker/live transactional tests provide the evidence above.


## Client delivery rehearsal — November 21

The owner requested the full event delivery path, then clarified that further implementation should stay on the client website side. Host testing stopped after the dedicated rehearsal. No Games frontend or host dashboard files were changed or published. The live Games manifest was source `7bb39738c4a748b2396afdb2dd2bcccd2085c526`, backend `cutcpkegxwhnafrvfbcd`. Focused frontend tests used an isolated archive of that exact source, rather than the different current local Games HEAD.

A real defect was reproduced by the rollback-only `supabase/tests/event-delivery.sql`: `create_hosted_event` initialized a new Trivia draft with phase `intro` and no pre-launch UI state. `private.setup_open` therefore treated it as launched, rejecting content preparation with `Setup is locked after launch`. Migration `20261121200658_restore_hosted_delivery_setup.sql` changes only initial Trivia `game_state` to the canonical `grand_lobby` with admission closed. Authorization, draft status, access-code generation, other game types and existing event rows are preserved. The migration was applied and the failing rehearsal then passed.

The rehearsal tests paid reconciliation, one canonical client/contact/request/handoff, request-to-event linkage, verified email portal claim, actual authenticated-role event visibility, publication, authored content preparation, lobby admission, player launch denial, hosted launch, private answer-key exclusion, server grading, podium/awards/photo cue, feedback invitation, canonical completion and frozen-result retention. All commercial data is rolled back. The countdown is simulated only in that transactional test. It is evidence for individual hosted Trivia, not certification of every game or delivery channel.

For browser evidence, a separate labelled QA client and one-question Trivia event were created with email jobs removed before commit. Event `37ecf9d2-d32f-4fb4-a69b-7ed9ae85a007` was shown in the actual client portal, which claimed the owner's temporary QA contact and displayed its event-day join link. The Host opened the repaired event and its lobby. Joining with the Host identity was correctly denied; a separate guest browser joined and received live lobby updates. Chrome control disconnected before launch; subsequent Host actions used the supported authenticated RPCs while the guest browser verified the actual five-second countdown, question, saved answer, 100 points, podium, feedback link, and completed results after reload. No actual customer event was touched and no charge was made.

The QA event is completed and archived, retaining its results. Its temporary owner portal contact was removed. Any pending QA host deadline jobs were cancelled. No portal invitation or customer lifecycle email was sent for the rehearsal. The invitation worker is deployed (version 24) and its frontend retry tests pass, but a fresh emailed sign-in link and email-provider delivery were not exercised; this remains a distinct verification limit. Help/reaction panels showed temporary unavailable states during the guest run; the core answer/result path passed. Further Host/game feature work is outside the owner's clarified client-website scope.

Validation: 40 focused frontend tests across 11 files passed against the live source archive; the orchestration merge gate passed with its documented layer/unsupported-game limits. The live database rehearsal passed through completed-event visibility. Anonymous callers still cannot execute `create_hosted_event`; existing authenticated host/admin authorization is unchanged. Advisors retain the expected warning for the pre-existing authenticated security-definer scheduling API; no new function or access grant was added. Prospecting, sequence follow-ups, and nurture remain disabled.


## Client portal invitation and sign-in repair — November 21

Scope was explicitly limited to the client website portal/invitation/sign-in components. No Host dashboard/gameplay source was edited. Changes were made in an isolated checkout of current Games `origin/main`; its runtime matched live source `7bb39738c4a748b2396afdb2dd2bcccd2085c526`, avoiding an unrelated stale local Games checkout. The repair commits are `8145ac834`, `da0c48062`, and `1d2a68421`.

The live invitation worker's Auth user-directory scan returned Auth API `500 unexpected_failure`. A service-only lookup resolves just the recipient of a claimed invitation. Delivery claims now prevent concurrent pending sends for the same contact, and a service-only RPC atomically records the provider receipt and contact status. A known receipt can reconcile without another email. Unknown send outcomes remain held and never report a completed send. Logs retain only safe failure codes/stages, with no sign-in tokens, raw upstream exceptions or message body.

A deliberate resend gets a fresh request key; an ambiguous request retains its key across retry/reload with session-storage and memory fallback. Expired/used callbacks are read from React Router's scoped location and return to the client sign-in recovery message with `/ClientPortal` retained. The email also contains a fresh-sign-in recovery link.

Live tests used the owner's previously approved QA Gmail alias. Provider receipts `01a1ffd4-57a8-76a2-bc47-562d76753854` (invite) and `01a1ffd4-7857-7260-a454-cf06fa4a00ec` (magic-link resend) were delivered; both were also found in Gmail INBOX. The actual email auth links signed in and claimed the QA portal, while RLS denied another client account. A used link was rejected, an identical invitation request sent no second email, a fresh resend restored the same portal identity, and the client could not issue admin invitations. The production self-service magic-link request was accepted and its separate `Your Magic Link` message arrived in Gmail INBOX at 3:44:38 p.m. Eastern. No claim is made that a human read these test emails.

QA contacts and generated test sessions were removed/revoked; dedicated QA clients with no events/contacts/handoffs were cleaned up. No customer event or marketing lead was created. Prospecting, sequence follow-ups and nurture remain off.

Verification: six Deno worker tests and 51 focused frontend/privacy tests passed, along with the production build, data-access boundary, documentation governance/lint and whitespace checks. The full application run passed 1,010 files / 13,339 tests and failed one static privacy test because it inspected only the old index file. The audit was updated to inspect the extracted handler while retaining its safe-persistence assertions; the whole affected privacy suite then passed in the 51-test focused run. The later scoped router-location fix also passed those focused tests and was verified in the browser preview. The database rollback test verifies the unique unresolved claim, atomic receipt/contact writes, replay/conflict protection, latest-contact receipt retention, verified-email portal access and restricted execution. Security advisors reported no findings for the three new invitation receipt/lookup functions.

The release build for `1d2a68421d5852f688372e9f136d35a9e4868f3e` has fingerprint `9d1cd6c72c582487847882590d0ecdd31b3b31bd7576075cd7d70c54170396a1`, production backend `cutcpkegxwhnafrvfbcd.supabase.co`, and all five retained feature groups. Edge invitation worker version 28 is live. Production deployment `dpl_C8ERxCdguAdG8PZ6sRB5ZZbZWHu9` reached READY at `teamtastic-game-1os9n1sbb-accendo.vercel.app`. The public manifest matches this source/fingerprint, and the live browser verified the expired callback returns to the correct recovery message and portal destination. Final QA client/contact counts are zero and prospecting/follow-up/nurture flags remain false.

Rollback: preserve invitation/provider receipts and the service-only lookup/receipt APIs while deployed callers use them. Disable portal sending before restoring an older worker. Restore only the prior client UI files through current main; do not roll back shared Host/game releases or enable prospecting.


### Client event details, payment status and next steps — 2026-11-21

Completed on the client portal only. Events use scheduled time and saved timezone, missing dates are explicitly unconfirmed, and duration/attendees/next steps are visible. Pending requests remain unconfirmed bookings. The authenticated account-summary RPC shows received payments, known quoted totals, remaining balances and refunds; unknown totals stay unknown. Paid/deposit/refund/processing states block another deposit, with the same check enforced in client checkout worker version 25. A failed summary cannot offer checkout.

The full application suite passed 1,014 files / 13,351 tests (one skipped); 175 focused client/security tests and the rollback-only commercial SQL test passed. The later explicit no-linked-payment wording passed the six-test affected suite. SQL covers unpaid/deposit/full/refund, unknown totals, viewer privacy and unlinked-account denial. Live signed-in API/browser checks verified event details, pending requests, no-linked-payment wording and empty proposals. No processor charge was made. Test financial records were rolled back and all committed display fixtures were removed.

READY production `dpl_Eo16P7Rh6CTHxBKpucn24QT4rZgR` serves runtime source `592b2463ef85b71d1659acad317ce2f6fbc6fb27`, fingerprint `ab19507479b187cdeb2df097ba5b07db845a3cfb392089ee196f65a8fad5722a`, correct production backend and all five retained groups. Builds, boundary, Deno typecheck, targeted lint and documentation checks passed. Host dashboard/gameplay source was left unchanged. Prospecting, sequence follow-ups and nurture remain off. Rollback only the client UI and client checkout guard together; preserve payment receipts and shared host/game releases.


### Client attendee invitations and joining — 2026-11-21

Completed on the client website only. Attendee forms and CSV imports validate data, skip duplicates and report actual saved counts. Saving an attendee is explicitly separate from sending an invitation. The attendee page opens the selected event's invitation composer and exposes only public player access. Closed/draft/unscheduled/missing-code events cannot send. Recipient/history errors have retry controls, and viewer contacts cannot send or cancel.

Immediate invitations retain a request UUID through uncertain responses; the server records a claim before sending, verifies matching replays and provider receipt persistence, and holds ambiguous/partial sends. Group delivery uses private recipient envelopes in batches of 100. Client scheduling permits future requests and unchanged cancellation only, without forged receipts. At execution the worker rereads the event and rechecks organizer permissions/recipients. Emails show the saved event timezone and player join instructions. The join page now shows the event title/public code and supports the full 32-character code limit. Native date-input handling was fixed after browser testing found Schedule remained disabled.

Verified live: the API and client Send now each sent one intentional invitation to the owner's existing QA Gmail alias; both appeared in INBOX. Replaying the same request sent no duplicate. Provider receipts: `01a20013-95b2-79a7-b80d-fafcda9e3b35` and `01a20025-3301-7343-8d64-827911232265`. Unlisted recipients, viewer sends and cancelled-event sends were denied. The browser skipped a duplicate attendee, opened the correct composer, saved a future 09:00 New York invitation as 14:00 UTC and cancelled it without sending. Guest lookup blocked early joining; opening only the labelled QA lobby allowed joining/rejoining without a client account. The attendee browser reached the player lobby and saved readiness. No host dashboard was opened or changed.

Eight Deno tests and the rollback-only attendee/permissions/join SQL test passed. Focused client/security checks passed 45 files / 192 tests. The broad run passed 1,013 files / 13,356 tests (one skipped) and failed one repository-placement check for a pure helper. Moving the helper to utilities fixed it; all 129 affected checks passed. Subsequent join-page checks passed nine tests, and final native schedule-input/draft/retry checks passed 16 tests. The full suite was not repeated after these scoped fixes. Production builds, typecheck, boundary, targeted lint and documentation checks passed.

READY deployment `dpl_FcrWyCHoHigSk8TTQtBu3M2RoCkT` serves runtime `b6c3249fb58015add5de733beac72ea5c05b311a`, fingerprint `45cea34f9fc59091dec2eaa2fa7198577c73d1c3cc6f06e5eb277f6dec2ec066`, the correct backend and all five retained feature groups. Invitation worker version 53 is live. Temporary QA client/contact/event/attendee/history/player/job/snapshot rows were removed, generated guest sessions revoked and the anonymous test account soft-deleted. Prospecting, sequence follow-ups and nurture remain false. The QA event had no host assignment; this evidence covers invitation/admission/readiness, not full gameplay or host-help acceptance.

Rollback the client invitation UI/worker and client scheduling guard together through current main. Preserve real provider receipts and never automatically release uncertain sends as new invitations. Keep outbound prospecting off and retain all shared host/game releases.


### Client post-event results repair — 2026-11-21

Completed on the client website only. Failed player/team loads show a clear retry state and hide totals/downloads; failed background refreshes also block stale reports, and exports pause during refresh. Individual-only reports avoid an unnecessary team request. Dates on screen, CSV and PDF use the scheduled time and saved event timezone, with validated account/UTC fallback. Missing/invalid dates say “Event date not recorded” and sort last; creation dates are never substituted.

Individual-player averages now use recorded individual-event player scores and their own denominator; team averages use recorded team-event team scores. Zero is included, missing/blank/invalid values are excluded, and averages retain up to two decimals. Inapplicable populations and missing scores are labelled separately. Exports share the same date/score rules; PDF text wraps and fitting event rows stay together across page breaks. No scoring writes, Host/dashboard source, database schema, RLS policy or worker changes were made.

Verification: 42 client/portal/repository files passed (271 tests), followed by all five affected PDF/export tests after layout refinement. Failures on either required query, retry recovery, cached-data refresh failure, disabled refresh downloads, timezone/date-line/DST cases, missing dates, zero/fractional/mixed score populations and export content were covered. Boundary, targeted lint, documentation checks and clean production build passed. The unrelated full game suite was not rerun for this targeted client report change.

Live API checks used an ordinary account's client-viewer contact with no event-host assignment: four participant rows, 150 individual-player average, 300 team average and 900 recorded points were returned, and a foreign client's result rows were denied. Temporary API sessions were revoked. The production browser showed the same values and correct New York/Tokyo dates, plus the missing-date label. Actual application-generated CSV/PDF exports matched those dates and scores; Poppler rendering verified the summary and four-page long-title pagination.

READY deployment `dpl_8ViiHdQbSAY7bk2B4FYSuKM9RERY` serves runtime `b137db346f1b38da1ad4b24ff9c3f4b99afd97ab`, fingerprint `41692118987dd86c49a120905452813e405e5c8a03172df16ef6f0ea665e2a7f`, the correct production backend and all five retained feature groups. The labelled QA client/contact/event/player/team/job/snapshot records were removed; final QA client/contact/event counts are zero. Prospecting, cold follow-ups and nurture remain false. No email or payment was sent. Roll back only client results/helper files through current main, preserving scores and shared host/game releases.
