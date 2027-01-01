# Eddy · Retention & Reactivation, Phase 2A and 2B

Local candidate based on the Phase 1 release. No deployment, production migration, enablement or outreach is authorized by this document.

## Access and purpose

- The server renders `/office/retention` dynamically after Office authentication. Its navigation link and data reader require both `EDDY_RETENTION_ENABLED=true` and an exact non-anonymous user ID match with `EDDY_RETENTION_OWNER_ID`. Both are server-only. The default is off. No sales brief setting enables this pilot or vice versa.
- A disabled or unauthorized request has no retention data access. The ordinary Office shell retains its own session, sign-out, navigation and operational counts. The assistant widget and question listener are suppressed on the review page.
- The archive count and link also require the existing Previous Inquiries owner email. The archive reader checks classifications, confidence and the false outreach approval field. Archive access does not confer retention access. The archive is separate from reviews. Events hosted for other providers supply no candidates.
- The dashboard provides no message editor, AI call, send, approval control, task writer or deal update. Review is internal only. No contact permission is inferred. Hold all communication until separate consent evidence, owner approval and delivery-time rechecks exist.

## How to interpret counts

The stable, invoker-only public RPC uses one read snapshot. The server validates version, categories, counts, timestamps and card shape, strips other fields and shows the oldest 50 due items with full totals. Counts represent records. The archive is read separately. A failed snapshot produces an unavailable state, never an all-clear.

- Customer reviews require the existing Phase 0D evidence revision, verified paid and won sale, matching completed event and recipient, 2,160 elapsed hours, and a valid scheduled readiness marker. Legacy pending records without a revision are counted only as holds. Previously cancelled records are excluded. Late evidence is never backfilled.
- Closed-lost reviews require an actual production lost deal and the configured 14–730 day interval. Loss reasons are screened conservatively for declines. This text screen cannot establish consent or interpret all agreed dates. Review the original decision manually. These rows are not customers, sent quotes or booked revenue.
- Checks include suppression, identity clashes, prior declines, refunds, new activity, competing work, linked incidents and game follow-ups. Where multiple due items conflict for the same prospect, the dashboard holds them. A missing dependency fails the read. Holds show a reason and count only. Records that never enter either source pool are absent.
- A narrowly scoped stable definer in the non-public automation schema rechecks a verified deal and returns only a boolean hold. It considers non-cancelled manual rebooking tasks and unresolved support issues on linked events. No service or browser grants on the private game tables or owner queue are added. Check grants, owner and execution plan against the shared schema before any release.
- Seasonal predictions, anniversary planning, feedback intelligence, message preparation and revenue attribution belong to later phases.

## Existing Warm Signals boundary

The selection list uses the restricted production prospect view. The existing signal writer has an additional classification guard, including a linked production deal and elapsed wait for closed-lost reactivation. The legacy manual form cannot substantiate a closed-lost deal and no longer offers that option. This change affects the existing Warm Signals path independently of the new pilot. It preserves its original switches. If that separate feature were enabled, its existing queue could still create tasks and change scores. Retention never invokes it. Keep the Warm Signals switch and lifecycle preparation schedule off.

## Local tests and future release review

Run `bash scripts/test-eddy-phase-0d.sh` with the local PostgreSQL 17 image. It provisions disposable offline databases with fictional fixtures. The synthetic writer test temporarily exercises the enabled branch inside a transaction and rolls it back. Do not run the fixture suites on a hosted database.

For any later approved release, reconcile the exact SQL version and shared dependencies, save the existing warm writer definition and grants, and measure the RPC under realistic volume. Verify the stage has the expected writer body, private tables and role permissions. Check office owner, unrelated admin, signed-out and anonymous roles. Compare queue and archive results with source evidence. Test a failed dependency, a changed payment and a new booking. Verify zero changes to business records, tasks, messages, enrollments and sender settings.

The existing Warm Signals selector depends on the new view. Apply the isolated migration before switching the website, with both pilots off. To hide the dashboard, leave its server flag off. To undo the selector change, restore the prior website first. A separate corrective migration should restore the saved writer if necessary, then retire only the new RPC, checks view, private helper and selector view in dependency order. Never grant the service role the owner queue or raw private game access to work around a failed read.
