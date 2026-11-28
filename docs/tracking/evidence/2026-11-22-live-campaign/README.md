# Live campaign and Website report recovery — November 22, 2026

Scope: Website and Website Office only. Game App and Host dashboard excluded. Stripe simulated; all outbound controls remain off.

## Controlled live Chrome test

The owner was signed in to Website Office. A synthetic QA offer generated all nine campaign assets. Saving the name, candidate limit of one and enrichment limit of zero succeeded. Campaign `60ac1ed7-611d-4909-a02d-c841c367dcff` remains paused and unapproved. No enrichment, research, approval, customer message or publication was initiated.

Screenshots and stored database proof are adjacent. Chrome extension automation subsequently timed out; a native Chrome check confirmed the saved draft. Further native navigation/fresh-tab automation stalled. This is an automation limit, not evidence that the Website navigation or owner login is broken. No other app/tab was operated.

## Repairs

- Distribution page: pending/rendering jobs retain the recorder; failed/canceled jobs can be queued again; completed jobs do not offer duplicate rendering. Six SSR page regression cases pass.
- Morning brief: the live database was missing four columns used by the page plus the voice enable flag. The narrow migration restores those fields with voice generation disabled. No scheduler or worker deployment was added. Private audio storage remains private; anon/authenticated roles cannot select daily reports and RLS stays enabled.
- Failed database loads no longer masquerade as empty history. Failed signed audio links show a retry message. Written-report send status, counts and action-queue access remain visible without voice. No raw provider error is displayed. Calendar report dates no longer shift to the previous day in Eastern time. Six SSR page regression cases pass, including the date assertion.
- Schema regression ran in a rolled-back candidate transaction and again after installation. It checks switch safety, private storage, accepted/rejected voice states and preservation of written-report fields.

## Remaining limits

A real encoded video, spoken provider conversation and audio playback are unverified. The saved November 22 written report says sent; a focused search found no matching message in the connected Gmail account, which does not establish delivery failure to the separately configured business mailbox. New customer reply/proposal sends remain unperformed; Stripe stays simulated. No launch sign-off was supplied or changed. The 24-hour observation window completed and the scheduled monitor subsequently refreshed the status to ready_for_signoff. Owner sign-off is still absent.

The existing security adviser report contains 127 notices (unchanged count from the earlier assessment), retained for the broader M49 audit. Health advisories were empty. No blanket grants, retention deletion or unrelated security change was performed.

## Release validation

The broad Node 22 thread-worker run completed 558 assertions across 84 files, with one worker startup timeout for BookingScheduler.test.jsx. That file was rerun unchanged and passed both assertions. All 560 assertions across 85 files therefore passed across the main run and isolated retry; the single broad invocation was not clean. No failing assertion was ignored and no test was excluded. The two repaired page files contain 12 focused cases; the report-date assertion also passed in its focused retry. Scoped lint has no errors and one pre-existing image warning. Final production build and TypeScript validation passed on Vercel. Local builds were limited by the temporary dependency symlink/Turbopack boundary and Google Fonts DNS access; the successful remote build is retained.

Final public release: `dpl_CCJ1WVb4ibaZqpbSSVSSGcFXZdGY`. All 106 public pages and seven anonymous API/access boundaries passed after promotion. Final live control read confirms every outbound switch remains off.

## Owner-reported non-receipt follow-up

The owner confirmed that the November 22 report has not arrived. The signed provider webhook does show recipient-server acceptance at 07:30 Eastern. The configured recipient uses Microsoft 365, while the connected Gmail account is different and contains no exact Message-ID match. This establishes a receiving-mailbox/routing investigation, not a proven sending failure. See daily-report-nonreceipt-trace.json for the message trace. No new message was sent, no recipient was changed, and M44 remains partial.

## Receipt subsequently confirmed

The owner subsequently found the matching 7:30 a.m. Teamtastic action queue email and clarified the misunderstanding about when it had been sent. This supersedes the earlier non-receipt report. The investigation is closed and no duplicate was sent. M44 remains partial only because verification of all owner panels is still incomplete.
