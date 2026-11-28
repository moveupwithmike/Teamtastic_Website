# Website Office panels and background-job assessment

November 22, 2026. Final Website deployment: `dpl_5kW3TZmPMxcdPSMTTZezUtn5NQPc`.

The current [module status table](../../EDDY_MODULE_ASSESSMENT.md) records 23 Working, 5 Partial, 9 Off, 2 Setup missing, 10 Not reassessed and 1 Pending. Working applies to the explicitly tested Website paths; the entire acquisition-to-delivery system remains uncertified.

## Repairs in plain English

1. A failed marketing, advertising, intelligence or work-history query could previously show a zero or say nothing needed attention. The affected dashboard section now says it is unavailable. Other successful sections remain usable.
2. A failed cost-history load no longer says no advertising costs have been recorded. A failed audio link no longer crashes the dashboard. Missing customer-lookup or classification data stops the work queue from presenting unverified customer details.
3. The daily review loop could mark a returned failure as a completed run. Its HTTP response and owner-action audit could also say success after a failed step. These now report failure.
4. An intentionally disabled review loop or morning generator previously returned a server error. Those scheduled requests now return a successful skipped result. A configuration failure remains an error. This changes reporting only; no switch was enabled.

## Verification

| Check | Result and limit |
|---|---|
| Automated Website suite | All 619 tests across 88 files passed, clean exit. The final run took 444.83 seconds. Providers are simulated in this suite. |
| Focused checks | 34 owner-panel tests and 38 worker/route tests passed. Optional-source query failures, rejected queries, audio signing failure, cost history, returned worker failures, disabled-job skips and owner error reporting are covered. |
| Types, lint and build | Local TypeScript, scoped lint and final production build passed. An earlier candidate failed type inference; the tuple-preserving fix passed. |
| Published public site | All 106 public pages and seven access/API boundary checks passed after promotion. |
| Protected Website Cron endpoints | Both reject invalid credentials with HTTP 401. No local CRON_SECRET was available, so positive-credential live calls were not made; protected skip/failure/success behavior was tested in unit tests. |
| Enabled worker completion | In the sampled hour, Gmail polling returned 12 HTTP 200 responses and booking reminders returned four. The broader 24-hour window includes 287 Gmail, 92 reminder and one daily-report HTTP 200 response. Two Gmail 401 responses were from curl/node clients. Raw counts are retained rather than calling every HTTP request successful. Log and SQL windows differ and are not a one-to-one reconciliation. |
| Recorded work | Mailbox healthy with a fresh successful sync; latest site audit healthy with 15 passed and zero failed checks; today's daily report recorded sent and has an HTTP 200 completion. The owner previously confirmed receiving that report. Selected enabled schedules show 1060 invocations and zero failed SQL entries. |
| Data access | Read-only audit of 27 Website tables: RLS enabled on all, anonymous SELECT denied on all. Twenty-five deny authenticated SELECT; leads and production_incidents use database-backed administrator policies. No grants were changed. |
| Existing tracking retention | The active daily 180-day funnel-event cleanup succeeded at 10:45 UTC. Zero older events remained at inspection. The cleanup was not manually invoked; no customer or audit records were deleted. |
| Production dependencies | npm audit --omit=dev reports zero advisories. Development dependencies are outside this audit. Packages and lockfiles were not changed. |
| Final controls | Prospecting, nurture, sequences, marketing email, proposal email, social, ads, discovery, autopilot and generator switches remain off. No email, research-provider action or real Stripe operation was requested. |

## Browser limitation

The signed-in Website command center loaded before promotion. After promotion, reloading through Chrome automation timed out and reset the connection. Rebinding to the same Chrome extension did not recover it. This is an automation-connection failure, not proof that the Website page failed. No post-release signed-in screenshot or private-page pass is claimed. M44 remains Partial until that final owner check can be completed. No native fallback or Game/Host tab operation was attempted.

## Scope and remaining work

`source-diff.json` lists eight Website runtime files and four test files changed from the verified preceding Website release. No dependency, hosting/cron configuration, database migration or Edge Function deployment changed in this batch. The Game App, Host dashboard, customer records and outbound settings were untouched.

M45 is Working for the stated enabled Website workers and gate/error handling; disabled acquisition and publishing providers remain untested and off. M44 still needs the final signed-in check. M49 still needs broader shared permissions and contact/audit retention review. M50 still needs remaining service/credential and broader dependency review. M32 remains simulated by instruction; M33 event delivery inside Game/Host remains excluded.
