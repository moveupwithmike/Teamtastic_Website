# Proposed verification and rollback — not executed

## A. Inactive source publication, only after explicit approval

1. Re-read remote main and confirm the proposed manifest/current tested source hashes still match. If they differ, stop and review the delta; do not silently carry old evidence forward.
2. Review the exact manifest, retain excluded raw local diagnostics and commit only the included paths on the existing QA branch. Nothing is staged or committed by the current review.
3. Push that reviewed source and open a **draft** PR using `PROPOSED_PR.md`. No merge or deployment is implied by publication approval.
4. Require all current branch checks: `check`, `database-regression`, `edge-functions-typecheck`. The unchanged CI database job uses isolated game-RPC fixtures. No live game operation is proposed. Do not alter workflows, bypass missing/failed checks or treat previous check runs as fresh results.
5. Verify actual Vercel deployment metadata against a pre-push baseline. Keep the local guard/cron hash unchanged. If an unexpected build/deployment appears, stop and report; do not remove the guard or proceed to merge.
6. Report the PR/check/deployment receipts for review. Merge only if the owner approval explicitly includes it; source-publication approval alone does not imply merge. After any approved merge, recheck source/main sync and prove no deployment started.

The 107 new local database checks are manual harness evidence; present CI does not execute those exact harnesses. Rerun the affected local stages sequentially if source, captured schema, permissions or relevant dependencies change. Keep failures and stop on renewed Docker instability.

## B. Future hosted read-only preflight — separately scoped

No hosted queries were run in this review. A future metadata-only preflight must establish:

- Correct Website project/database, PostgreSQL version and intended invoker/login identity; no secrets printed or captured in Git.
- Required table/function/trigger presence and exact signatures, owners, invoker/definer flags, search paths, ACLs, RLS policies, memberships and dependencies.
- Exact current finalizer/stop-check definitions and fingerprints, saved privately and compared to the tested baseline. A mismatch is a blocker, not permission to overwrite current code.
- Actual new-object permission needs for the restricted executor; replay permitted and denied operations locally with that role. Preserve old-role permissions and no-extra-networking constraints.
- Existing worker, callback, reconciliation and scheduler references. Read status **counts**, not contact bodies, for accepted/uncertain/pending attempts and active enrollments; absence of a currently running query is not proof no callback can arrive later.
- Sending/enrichment and other restricted controls stay off. Missing/unknown control fields must not be classified off.
- Receipt/history activity and protected-record impact are covered by an explicitly approved application window/record scope. `recoverMarketingHistory` runs before the sender's off check; do not use that worker as a harmless off-state probe.

Preflight means catalog/control/count reads only. Do not execute a `SELECT refresh_*` as a read-only smoke test: these functions write schedules. Do not call provider workers, install SQL, create fixture rows, run a rollback-only write transaction, modify grants, or disable receipt capture under this preflight scope.

## C. Future installation and hosted verification — additional approval required

This step is **NO-GO now**. Once prerequisites and a bounded rollback/record scope are reviewed:

1. Save exact before definitions/ACLs/trigger/catalog/control baselines and the approved existing-record list. Agree what callback/history-repair activity may occur; maintain capture/recovery integrity. If named-record immutability cannot be guaranteed under the approved scope, stop before installation.
2. Apply only the newly reviewed atomic packages, in dependency order. The current saved-date SQL is not a complete installer for missing handoff prerequisites or restricted-login setup.
3. Verify resulting catalog/function/ACL/RLS definitions, new trigger scope, source fingerprints, grants and unchanged controls **read-only**. No provider call or existing-record refresh is part of this check.
4. Use an explicitly approved labelled QA fixture scope, separately approved writes/cleanup and no sender/provider for behavioral proof. Do not classify QA records as production in the shared system to bypass safety checks. Keep positive dispatch tests in an isolated database/fake sender until separately authorized.
5. Test API acceptance/no date, both receipt/finalization orders, intended calendar dates, late processing, duplicate receipts, stop-first behavior and three-email completion. Check source/approval/task integrity and exact cleanup, then compare control/protected baselines again.
6. No mass enrollment refresh or historical backfill. Any reconciliation is a separate per-record approved list with verified history and current stops. Never reactivate stopped/completed rows or reuse an approval.

A local PASS, source merge or installation success is not permission to enable enrichment/sending, change scheduling controls, contact prospects or activate providers.

## D. Rollback boundary

**Source-only PR:** before merge, leave the draft unmerged/close it. After an authorized merge, revert through another reviewed PR without force-pushing or deleting history. Preserve evidence and the deployment guard. Source-only rollback does not touch data or restore old live settings because this publication does not change them.

**Future database application:** capture the actual pre-application definitions/ACLs first; an exact hosted rollback cannot honestly be pre-certified without that baseline. Plan an atomic removal of only the two new delivery hooks and restoration of the captured finalizer/stop-check behavior and ACLs. Use explicit dependency checks and RESTRICT semantics; no broad CASCADE drops, role/service inheritance or permission expansion. Preserve policy/history/diagnostic data for audit until a separate cleanup decision; do not blindly drop tables containing real records.

Date rollback is **not** a blanket replay of old values. Replies, opt-outs or delivery changes committed after the baseline must survive. Leave uncertain dates on hold; any per-row restoration needs expected-current-value checks, verified provenance and separate approval. Never restore unsafe acceptance-plus-minute scheduling and then activate sending.

Local transaction rollback was tested. A complete hosted uninstall/data rollback has **not** been rehearsed or approved, and must be adapted/tested against the captured hosted baseline before installation.
