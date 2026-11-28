# Disabled-module readiness review

Assessment date: November 22, 2026, America/New_York. This is a code/readiness review of nine Website modules, not an activation or a live acquisition test.

**Conclusion: enabling the switches alone would not make all nine modules operate reliably.** Some normal paths work in simulation, but the review reproduced completion/history and sequence defects and found missing live setup.

Operating state remains **Off** for all nine automatic modules. The pre-existing owner-confirmed manual Apollo search command is separately enabled; it was not used. All actual research, enrichment, scoring/drafting, warm-signal, nurture, cold-email and advertising controls remained disabled. Several cron schedules still exist and are active, but their feature gates are off; a scheduled worker is not proof of an active campaign.

## Results by module

| Module | What passed | What prevents calling it ready |
|---|---|---|
| M07 Company/contact discovery | Deployed worker saved a mocked Apollo search result. Manual approval/limits have existing tests. | Automatic campaign discovery sent per_page=10 with the global per-run setting at 1. The campaign query overrides that setting. No active approved researching campaign is selected; actual Apollo account access was not tested. |
| M08 Contact enrichment | Deployed worker accepted a mocked verified work-domain contact and recorded research-seed classification. Live claim function bounds daily attempts. | A forced enrichment receipt update failure was ignored and the response still reported completed=1. Completion/recovery writes need checking before paid use. |
| M09 Company-news research | Mocked relevant news produced a signal. | Live signal_sources has zero provider=gdelt rows. The worker requires that row and its missing-row error was reproduced. External GDELT behavior was not exercised. |
| M10 Scoring/drafting | Real database scoring produced the expected 84 points and score history for a synthetic prospect; deployed pipeline simulation created a review-only draft. | Automatic operation requires both scoring and drafting gates and a selected approved researching campaign. No isolated scoring failure was found in these checks. Upstream/downstream repairs are still required for the full pipeline. |
| M11 Public buying signals | Filtering/capture path ran with mocked Reddit data; existing manual discovery tests passed. | Required reddit-approved-api source row is absent and commercial approval is false. Draft insert failures are ignored while the opportunity is marked drafted. The source-settings action also reports saved after a zero-row update. No external Reddit request or public response was made. |
| M12 Warm relationships | Existing simulations exercise manual signals and review actions. Backend permissions and disabled gates passed connected checks. | Reactivation queue errors are ignored by the settings action, which still reports settings saved. Job changes/promotions require supplied signals; this module does not itself provide a complete external job-change discovery feed. |
| M19 Advertising | Google/Meta adapters passed existing mocks; deployed monitor built a pause request for an over-cap simulated campaign. | Zero campaign mappings exist; advertising and safety-monitor switches are off. Real account permissions, mapped budgets, spend reporting and pause behavior remain unverified. No ad account or campaign was changed. |
| M25 Approved cold emails | A mocked approved production draft reached the deployed send path. | After simulated provider acceptance, a failed messages insert was ignored and sent=1 was reported. There is no reliable accepted-send reconciliation path like the repaired Website reply/proposal modules. Sending is also gated by inactive scheduling, outbound mode, campaign approval and passed certification. |
| M28 Follow-ups/nurture | Existing template and stop-rule checks passed; simulated follow-up/nurture paths ran. | Follow-up position/timing advances on draft creation, before approval or delivery. The last draft marks the sequence completed. A failed step lookup is also treated as completion. Nurture reports sent after forced failures of both notification and message receipt writes. |

These are findings, not implemented fixes. No Website runtime file, worker deployment, campaign, credential, provider setting or production control was changed by this review.

## Evidence and test meaning

- **16 targeted simulations** executed archived deployed worker code and current Website action code, with authentication/database/provider dependencies replaced by controlled fakes. Several deliberately reproduce defects. A passing reproduction means the bug was observed, not fixed. No worker business-logic simulation is claimed as a positive live authentication/provider test.
- **35 existing Office tests** across four files passed: advertising adapters, organic-discovery safeguards, relationship/action success paths and Eddy action handling.
- **14 existing Edge/helper tests** passed with Deno network access denied: campaign targeting, signals, sending-window/domain rules, nurture templates and injected-dependency nurture flows.
- **Connected database regression** passed under service_role using synthetic company/contact/signal rows. It verifies actual scoring/history, warm/reactivation off gates, enrichment/outreach claim denial and nurture/prospecting reservation denial. It never updates system_config and compares the complete control-row hash before/after. All fixtures roll back.
- **Live metadata** confirms zero required news/Reddit source rows, zero mapped ad campaigns, no active selected/approved researching campaign, and no passed final certification. Backend function/claim permissions and relevant uniqueness indexes were reviewed.
- The final live snapshot shows all automatic action switches off and zero residual review fixtures. No actual provider lookup, email, ad action or Stripe operation occurred.

The archived source manifest records deployed versions and hashes. Seven workers include an older named-service-key authorization helper; their current entrypoints use webhook authentication, so that difference alone was not classified as a reproduced activation failure. A stale campaign-search helper inside the scoring deployment is also unused by that worker's current entrypoint. The review distinguishes source differences from demonstrated defects.

The complete database definitions and provider source snapshots are evidence, not instructions to deploy or execute them. Run the simulation harness from the repository root; it reads the archived sources and writes only temporary result files. The SQL regression requires the existing management connection and must retain its rollback and no-control-update constraints.

## Recommended repair order, with everything still off

1. **M25/M28 delivery and progression:** make accepted emails record reliably; add recovery that never resends an accepted message; advance follow-up steps/timers only after accepted and recorded delivery; distinguish database errors from missing steps.
2. **M09/M11 missing research setup and consistency:** restore required source records in a disabled state, preserve the commercial-approval gate, reject zero-row settings saves, and make opportunity/draft saves consistent and retryable.
3. **M07/M08 discovery/enrichment:** enforce the configured discovery batch limit and make enrichment completion/history failures visible and recoverable.
4. **M12 relationship work:** propagate/react to reactivation queue failures and verify deduplicated signal/task recovery.
5. **M19 advertising:** prepare exact reviewed mappings and mocked failure checks; leave spending and writes off. Any real provider test remains a separate action.
6. Run a complete synthetic search → enrichment → score → review → approval → simulated send → reply/opt-out → follow-up-stop journey. Keep all actual controls off throughout.

Stripe remains simulated. Game App and Host dashboard code, records and deployments were not inspected or changed.

Provider request shapes were checked against primary documentation: [Apollo People Search](https://docs.apollo.io/reference/people-api-search), [Apollo bulk enrichment](https://docs.apollo.io/reference/bulk-people-enrichment), and [Google Ads API version lifecycle](https://developers.google.com/google-ads/api/docs/sunset-dates). These documentation reads do not establish access to the user's provider accounts.
