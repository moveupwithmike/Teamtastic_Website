# Eddy’s Morning Sales Brief · Phase 1A and 1B

Local development based on `83764b7`. The pilot defaults to off. No live records or credentials are included.

## Access and boundaries

- The two entry points are `/office` and `/office/morning-brief`. The latter keeps reports and chat at `?view=archive` for the pilot. Existing office tools outside this panel retain their own permissions and controls.
- Both use the existing signed-in office check. Additionally, the server requires `EDDY_SALES_BRIEF_ENABLED=true` and the signed-in user's exact Supabase Auth ID in `EDDY_SALES_BRIEF_OWNER_ID`. Missing values, another admin and anonymous identities fail closed. Keep both variables private. No browser query parameter grants pilot access.
- The shared server reader calls only `public.get_eddy_morning_sales_brief()`. The local migration adds one stable invoker routine. Execution is restricted to the server role and owner. It creates no new scheduled work, and changes no existing view, row policy, trigger, data or outreach setting. Keep the underlying private queue grants intact.
- The function takes no user input. It uses one database snapshot per request. The client receives six totals and at most twelve cards per category, with no raw email, transcript, body, recipient address, meeting link or CRM identifier. Interaction only selects and expands cards. No model, provider, draft creation, approval, scheduling or sending is involved.
- Existing email reports, voice summaries, task processing and chat are unchanged. Their totals can differ because they use other definitions and timestamps. The dashboard keeps its separate operational task list. The panel replaces its three-queue all-clear for the pilot.

## Counting rules

Each section counts its own review items. Never add these totals together to infer unique customers. A person can have distinct inquiries. Exact prospect, deal and form links take precedence over company names. Records without reliable attribution can be absent even when they appear in the general work queue.

| Section | Rule |
| --- | --- |
| Customer attention | Due urgent or payment-related work tied to a verified paid, won opportunity. Internal review remains possible on a contact hold. |
| Qualified inquiries | New today in New York. Explicit qualification, a score of at least 70 plus package or event-date evidence, or a current buying signal at 75% confidence or higher. A score alone does not qualify. |
| Follow-ups | Due and overdue actions, earlier unresolved qualified inquiries, missing call outcomes, responses after proposals, expired or uncertain offers. A scheduled call alone never establishes attendance. |
| Proposals | Latest sent proposal for an open proposal or decision-stage deal, with matching recipient, provider reference, send time and a current deadline. Approved drafts are excluded. The follow-up date stays on the same card. |
| Previous customers | The same evidence, identity, cooldown and ready marker required by Phase 0D. The routine uses the service-readable evidence source and eligibility table. It never calls the processor or grants access to the owner queue. Couple any future changes to those rules with the parity tests. |
| Research | Open manual research tasks with both person and task classified as research. Deduplicate by person, check current classifications and exclude existing CRM overlaps and suppression. No promotion to leads or permission to contact. |

The seven Previous Inquiries and externally hosted Warm Prospects are separate. Their archive and private historical contact tables supply no candidates. A genuine independent Teamtastic inquiry stays eligible on its own evidence. Never infer a relationship from a shared employer.

Gmail ingestion can miss messages sent manually by the owner. A missing recorded answer is a reason to check a thread. The view warns when Gmail is absent, unhealthy, still syncing or more than one hour old. A matching draft on file only means the evidence supports its association. Communication readiness requires further review.

## Verification and release boundary

Run `bash scripts/test-eddy-phase-0d.sh` with a locally cached PostgreSQL 17 Alpine image. This also runs `supabase/tests/eddy-morning-sales-brief.sql` on disposable synthetic data, including role restrictions, six categories, repeat reads, 105 research candidates, a day boundary, stale mail, wrong recipient, refunds, opt-outs, appointment outcomes and expired proposals. The older game RPC, ROI, website and Edge Function suites are separate.

Only after a future release decision, verify the new SQL against the target schema, measure the query plan and latency on realistic volumes, confirm role grants, and compare cards with source records under the intended signed-in account. Test a second office admin and a signed-out session. Require a separate decision before any outreach. Disable the pilot through its server flag to return to the previous pages without changing customer records.
