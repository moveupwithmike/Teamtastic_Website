# Website data and service verification

Date: November 22, 2026. Published Website deployment: `dpl_psZwyLj3c8bkgXsA7swHDBoogQ3K`.

The [current status table](../../EDDY_MODULE_ASSESSMENT.md) now records 26 Working, 2 Partial, 9 Off, 2 Setup missing, 10 Not reassessed and 1 Pending. Working means the stated Website paths and rules passed their checks; it does not certify the excluded applications, inactive providers or the complete autonomous business pipeline.

## What was fixed

The Website Office connection cards called a service connected solely because environment settings existed. The cards now say **Read-only configured** until there is verification evidence. Search Console says **Read-only verified** only when its configuration is present and its latest report is current and successful. Error/stale reports do not produce that verified label. The existing layout and controls are unchanged.

Only `src/app/office/(private)/command-center/page.js` and its existing parent-folder page test changed in the deployed source. A new rollback-only SQL regression was added to the repository. No dependencies, environment credentials, database schema, Edge Functions, cron configuration or outbound switches changed.

## What passed

| Check | Evidence and limit |
|---|---|
| Website tests | 622 tests across 88 files passed with a clean exit; includes 37 owner-panel tests. Providers are mocked in this automated suite. |
| Build and lint | Production build, its TypeScript check and scoped lint passed. |
| Public Website after promotion | 106 pages and seven access/API boundaries passed; booking configuration reports ready. |
| Signed-in Office pages | The owner confirmed Dashboard and My work load, then confirmed Lead-source ROI and Activity load after receiving their links. This is owner-observed evidence; Chrome automation was unavailable and no new screenshot is claimed. |
| Data access | Connected tests exercised anonymous and ordinary signed-in callers against 27 Website tables. The signed-in caller's self-claimed admin metadata did not grant access to database-admin records. Ten sensitive public-schema functions remain backend-only. |
| QA and history | QA lead/prospect/deal lineage stays excluded from production. Classification history rejects overwrite and deletion. All synthetic fixtures rolled back; zero QA fixture leads remain. Earlier atomic reply/proposal receipt and replay tests remain valid. |
| Private media | Both Website media buckets remain private; both classification views remain restricted to the backend. |
| Retention | The existing daily 180-day tracking cleanup was already verified healthy. The current Website policy retains enquiry/booking/payment/correspondence records as needed and handles removal requests by manual review. No new contact/audit deletion rule was introduced, no removal request was processed, and no real customer data was deleted. This closes the configured Website retention checks; it is not an audit of every shared Game/admin object or all privacy procedures. |
| Database health | Project ACTIVE_HEALTHY; health advisor returned no notices. Only Website data/functions were tested in the shared project. |
| Dependencies | Full npm audit, including development tools, reports zero advisories. Packages and lockfiles are unchanged. |
| Resend | Existing owned QA proposal delivery record returned HTTP 200 with last_event delivered. No new email was sent. |
| Google Calendar | Existing local Website credentials refreshed successfully and a read-only availability request returned HTTP 200 without calendar errors. No event was created or changed. |
| Zoom | Existing credentials returned a valid OAuth token with the meeting-create/delete scopes used by Website scheduling. A user-directory read returned error 4711 because that unrelated read scope is absent. No scope was added and no meeting was created/deleted. Today's earlier controlled booking creation/cancellation proof remains the write-path evidence. |
| AI and voice | Today's earlier real Website text/speech tests and owner-confirmed microphone reply remain the live evidence. OpenAI/ElevenLabs keys are absent from this local environment, so new direct provider calls were skipped. This is not proof that deployed Website keys are missing. No production secrets were exported. |

`service-readchecks.json` retains the original check outcomes, including the rejected Zoom identity probe and missing local keys. `zoom-permissions.json` explains that scope mismatch rather than disguising it as a passing user lookup. The old local Supabase service-role key also remains unusable for direct local admin calls; the deployed Website and existing management connection were verified separately. Local maintenance-credential refresh is not represented as completed.

## Current module decisions

- **M44 Working:** the previously missing final private-page check is now confirmed by the owner, alongside the passing failure-handling and daily-report evidence.
- **M49 Working for the stated Website data/history/retention contracts:** connected role, lineage, history, view, bucket and configured-retention checks passed. Broad shared-database certification and processing an actual deletion request are not claimed.
- **M50 Working for deployed Website hosting and the stated service paths:** build/public access, dependency audit, database health and provider evidence pass within the above limits. Optional inactive acquisition/publishing providers and live Stripe are excluded from this working scope.
- **M32 remains Partial:** actual Stripe provider verification stays simulated by instruction.
- **M33 remains Partial:** delivery inside the Game App/Host dashboard remains outside the permitted Website-only boundary.

All email, prospecting, nurture, sequences, social, ads, discovery, generator and autopilot switches remain off. No real Stripe request, new email, research-provider action, customer deletion, Game App change or Host dashboard change occurred.
