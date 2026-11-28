# Hosted corporate game-show pilot — November 21, 2026

## Production state

Campaign: [Hosted corporate game shows — first customer pilot](https://www.teamtastic.events/office/campaigns?id=2db3bb98-3d4d-4156-bd22-5d0b639bae37).

The owner chose hosted corporate game shows. The new bundle contains a LinkedIn post, video cards/caption, optional ad copy and an inquiry reply, with no invented prices, availability, testimonials or buyer intent. It remains unapproved and paused for owner review. Ad copy does not authorize publishing or spend. The existing holiday campaign was preserved.

Sender: `Michael at Teamtastic <michael@tryteamtastic.com>`. Replies return to that monitored mailbox. Owner-supplied mailing address: `4009 Corning Pl Dr E2 #362`, `Charlotte, NC 28216`. Cold initial/follow-up drafts include identity, promotional disclosure, postal address and reply-based opt-out. Approval requires the configured address, Teamtastic identity and `reply no thanks` text.

Research, prospecting and cold follow-up switches remain **off**. Live verification found zero leads, prospects, research candidates and open tasks. Transactional rehearsals left no fake sales records. No prospecting email, search/enrichment request, charge or ad purchase was made during this launch preparation. Read-only provider checks returned Apollo/Resend/Stripe HTTP 200 with zero credits and messages; live Stripe authentication is not a sandbox Checkout test.

Production deployment: `dpl_Dd5hD9j9jBcUBS6xcKt4NQQwFVsd`, promoted after its build reached READY. It adds owner-only triggers for controlled server-side mail certification. The earlier `dpl_FDqzkg9LepZaPmu3hrsSTEx2hpoa` fixed null results from unavailable optional legacy certification views. Isolated production snapshots included intentional dependencies rather than the entire dirty working tree.

## Activation and limits

1. Review/edit the campaign assets and approve the bundle in Office.
2. Choose **Turn on customer research**. Fresh Apollo authentication and the master switch are required. The button starts discovery immediately; weekday discovery/enrichment/drafting schedules continue it. Research activation does not enable sending.
3. Review each verified business contact and its exact message. Approval promotes only the contact's prospect classification, never inventing an inquiry or buying intent.
4. Finish [final certification](https://www.teamtastic.events/office/final-certification), then use the existing controlled inbound → proposals → outbound activation flow. Each proposal and commercial commitment still needs its existing review.

Default audience: U.S. organizations, 25–250 employees; people operations, HR, employee experience, executive assistants, office managers and chiefs of staff. Campaign settings can be edited while paused. Limits are 30 discovered candidates, 25 attempted enrichments total, and 5 enrichment requests per day, including failed attempts. There are no blind paid retries. Only verified work emails matching the company domain and target role/size become contacts. Provider matches are associated by person ID, not response order. Excluded domains are checked locally.

Sending requires an active approved campaign, final certification, a fresh verified sending domain, review mode, individual approval and production-classified contact. The shared reservation caps prospecting at five messages per weekday, 9 a.m.–5 p.m. Eastern. Atomic one-message claims prevent duplicate workers and overlapping same-company sends; the sender also checks a 14-day company cooldown. Replies, suppressions, stopped/converted prospects and booked customers block cold sends. Existing bounce/complaint controls remain authoritative. Uncertain stale sends generate a reconciliation task and are held, never automatically resent.

Two reusable follow-up templates are prepared, four days and seven further days later. Every rendered follow-up returns to review, carries the current postal footer and stays within its campaign. An outstanding draft prevents the next follow-up from being drafted early. Replies/bookings/suppression stop the existing sequence. **Turn Eddy off** pauses research and cold sending without disabling genuine inbound inquiry capture.

## Observation and remaining evidence

Certification `f0ad80d1-cf36-468b-bd51-8fcf08de2466` started at **2026-11-21 20:58:08 UTC**. Its 24-hour window ends **November 22 at 3:58 p.m. Eastern**. The existing hourly observer is active. Initial checks: healthy conversion pages/mailbox; zero critical incidents, failed core jobs, failed notifications or payment reconciliation issues. The first real customer journey is explicitly a post-launch milestone, not a prerequisite for finding that first customer. No timestamps or owner sign-offs were backdated.

Completed in the continuation: Safari/Firefox inquiry verification, actual sending-domain inbox/reply round-trip and owner delivery-readiness confirmation. Still pending: actual Stripe provider sandbox Checkout, campaign approval, elapsed observation and named owner sign-off. The owner explicitly chose **Leave the Stripe test pending** on November 21. CLI credentials expired October 2 and the dashboard requires authenticator sign-in. No live payment was attempted. Owner attestations retain actor, time, result and notes; no owner attestation was fabricated.

## Completed remaining checks — November 21 continuation

The owner explicitly authorized two internal QA inquiries, one test email from `michael@tryteamtastic.com` to `accendollc@gmail.com`, and the reply “Launch test received.” He separately confirmed he can host the offered corporate show and will approve each booking's format, group size, date and quote before committing. That confirmation was recorded as owner operational evidence, without claiming participant load testing.

Actual Safari and Firefox on the owner's Mac each submitted `/virtual-team-building` through real automatic Turnstile verification, displayed **Your event brief is saved**, and persisted one linked CRM inquiry/prospect with name, company, group size and occasion. Each generated a customer confirmation and internal alert; all four notifications were sent. Both customer confirmations appeared in the owner's Gmail INBOX. The narrowly scoped cleanup removed the two QA leads, two prospects, four notification rows and two tasks after verifying no payment, booking, deal, client, conversion or capacity relationships. No real inquiry was included. Immutable audit evidence remains; the sales queue is empty.

The sender test used production Resend and the configured Michael identity. Provider ID: `01a2001a-9741-74e6-96e9-b0154279304c`. Receiving Gmail message `1a2001a9b83c5c1f` was in INBOX, with SPF, DKIM for `tryteamtastic.com`, and DMARC all passing. Reply-To was `michael@tryteamtastic.com`. The authorized reply was sent as Gmail message `1a2001b07c5bdca7`. A server-side check authenticated the monitored `michael@tryteamtastic.com` profile and directly found reply `1a2001b0b0595017` outside spam/trash. Inbox/reply evidence is now passed, based on actual messages rather than provider acceptance alone.

The mail test exposed an authentication mismatch: the website uses a named backend secret, while the old Edge service gate recognized only the default secret. The shared helper now recognizes registered named backend keys, rejects unknown keys, and does not fall back to the retired legacy JWT when modern keys exist. This helper version was deployed with `run-email-certification` v23. Four certification-handler tests plus a named-key/retired-key regression test cover the boundary. All 92 Edge tests, Edge typechecks and focused Deno lint pass; all 506 application tests and application typecheck pass. The new production build passed and the actual owner-trigger flow worked.

The certification workflow exposes only fixed owner-test recipient/sender/content and a fixed reply query, requires backend service authority and an active certificate, verifies the sender domain, uses an idempotency key and records results in `agent_log`. Office triggers additionally require the signed-in owner. It creates no sales objects and enables no sales flags. The initial default-only service check rejected the first attempt before sending; one actual test message was subsequently accepted. A proposed full production environment download was rejected by automatic approval review as unnecessarily broad. The successful server-side workflow kept provider credentials on the server; no environment export was performed.

Current status: **seven of eleven campaign launch checks passed**. Only campaign assets, Stripe sandbox, elapsed observation and final named sign-off are pending. Research, enrichment, prospecting and cold follow-ups remain off. Existing hourly observation continues; no activation or outbound run was scheduled.

## Verification

- 506 application tests and 92 Edge tests passed after the continuation; application and Edge typechecks passed. ESLint has one existing image warning. The deployed Next 16.4.6 build passed. `npm run check` passes lint/typecheck/tests and stops at the dependency audit: 46 existing findings (34 high, 11 moderate, one low), with no critical finding or Next advisory. Four duplicate generated `.next/types/* 2.ts` cache artifacts were moved to a temporary archive before the earlier check. New Deno modules passed lint using the repository's inline-import convention (excluding Deno's `no-import-prefix`/`no-unversioned-import` rules).
- Nine SQL rehearsals passed under production service-role privileges, with all fixtures and queued provider work rolled back: inquiry sync, payment recovery, event delivery, Gmail reply controls, nurture stops, portal invitations, campaign controls, sales workspace and bounded intake batch.
- Campaign SQL covers approval and off switches, daily/campaign caps, atomic claims, missing-certification denial, stopped-contact denial, candidate cap, owner pause and browser-role denial.
- Bounded smoke: 20 inquiry syncs plus retries, 40 unattempted notification records and 20 owned tasks, all rolled back. Fifteen live landing-page GETs at concurrency three all returned 200 (median 1,317 ms, maximum 2,002 ms). This is not a large-event participant capacity test.
- Signed-in owner Office, campaign controls, provider-check action and final-certification page verified in Chrome. Provider diagnostic dispatch works as service_role; hourly read-only checks maintain freshness.
- Supabase health advisors returned no findings. New tables/RPCs use RLS/service-only grants and invoker rights. Existing shared Games-project security findings remain; these were reviewed, not represented as fixed.

## Deployment/schema references

Source migrations: `corporate_campaign_launch_controls`, `campaign_dispatch_permissions`, `campaign_send_requirements`, `eddie_sales_workspace`, `campaign_provider_refresh`, `campaign_readiness_dispatch_fix`, `certification_observer_read_permissions`, `campaign_customer_stop_conditions`. Supabase assigned live migration versions at application time; filenames retain their CLI-generated source timestamps.

New worker: `check-sales-readiness`. Changed workers: discovery, enrichment, deterministic campaign drafting, approved outreach and sequence follow-ups. All retain webhook-secret authentication. Provider diagnostics reuse discovery authority but perform only authentication/domain/account GETs. `sales-provider-readiness` runs hourly; `campaign-send-reconciliation` runs every 15 minutes. Service-role cron grants are read-only for the invoker certification observer; no public browser access was added.

Rollback: turn off the campaign in Office to stop research/outreach; leave inbound operations running. Application rollback can promote the prior production deployment. Do not drop additive data structures or restore historical fake inquiries. Reconcile any uncertain provider outcome before approving a retry.
