# Three-contact beta completed — December 13, 2026

**All three approved lookups executed sequentially. Exact total: 3 Apollo credits. Two eligible research contacts; one correctly rejected result. Enrichment off and batch closed.**

| Contact | Actual result | Verified cost |
| --- | --- | --- |
| Alina Pakhucha / Valor Software | Earlier lookup: verified work contact saved; company75 employees; score60; one open review task for michael | 1 credit |
| Ngoc Tang / Anju Software | Exact-ID lookup: verified work contact saved; company140 employees/domain anjusoftware.com; score50 (company35, role15, signal0, intent0); one open review task for michael; one score-history row; no messages/drafts | 1 credit |
| Steph Liderman / saved preview Somnio Software | Same person ID now returns Contexto Investments, Argentina,14 employees. Does not meet approved US/50–500-employee criteria; finalizer returned no_match. No contact/company/score/task created; saved response retained for review. No retry or substitute | 1 credit |

A paid matched-person response may still fail Teamtastic's eligibility filters. “no_match” here is the application's rejection outcome, not an Apollo-null/no-charge response. Do not infer that Steph still works at Somnio from the older preview. No outreach approved for any contact, and no interest/event need inferred from fit scores.

## Guard change, authorization and test proof

Owner explicitly approved the bounded adjustment and completion in Codex. Installed migration 20261213155258 adds two backend-only allowance tables and a service-only SECURITY INVOKER helper, then changes only the queue's daily-budget branch. The ordinary one-contact-per-Eastern-day rule remains for contacts outside a registered batch. No Website/Edge worker/UI deployment was needed.

The closed-by-default allowance requires1–3 exact versioned person/candidate IDs, contiguous sequence, max3 reserved credits total, same owner, expiry within24hours and full previous-result settlement plus independent billing evidence before the next lookup. Existing receipts, fresh verified1-credit rate, off-controls, exact candidate version, unique candidate approval, atomic reservation lock, worker claim and no-retry guards remain. The actual batch expires after1hour and is now inactive; all3 one-credit reservations and ledger attestations remain for audit. No IDs are hardcoded in the migration.

23 database checks passed inside BEGIN/ROLLBACK; pg_net dispatch rows were rolled back before commit.12 existing Office approval tests and16 worker tests pass, including parallel claim/replay, flags, timeout and wrong identity. No test fixture retained. Installed queue definition matches the tested source. Anonymous/ordinary-client table access and helper execution are denied; service execution allowed. Security advisor WARN count615 unchanged; two INFO notices reflect intentionally RLS-enabled, no-client-policy backend tables (https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy). No broader security certification.

## Sequential execution and real account billing

Alina's actual1-credit ledger was rechecked before registration; her existing request was counted without rerunning. Then Ngoc's receipt/approval/queue used the existing RPCs through the connector; manual switch off immediately after completion. Only after independent ledger rose from December13 total1 to2, cumulative2 to3 and balance2498 to2497 was Ngoc attested at1 credit. Steph then queued under the original remaining1-credit maximum, completed no_match and manual switch/batch were closed. Final refreshed ledger shows December13 API total3, cycle total4 including prior Ashley1. The worker's actual_credits=null/billing_verified=false fields remain honest; separate backend attestations record the account proof.

No phone/personal-email/waterfall reveal, automatic retries or extra contacts. This was connector-driven approved execution, not an Office browser approval test. No credentials were read or exposed.

## Safety, status and next step

Final full configuration values match pre-run values except normal updated_at metadata. All manual/automatic enrichment and all restricted marketing controls off; rate/cost fields null again. Ashley contact/company/task hashes match before/after; original task unchanged/open. All new research contacts have zero messages and outreach drafts. Stripe untouched/simulated; gameplay/server/Host untouched.

Next is owner review of Alina and Ngoc and their unsent draft previews. Steph needs no replacement lookup under this spent authorization. A new contact would require a new defined test budget. Wider module readiness remains Partial outside recorded controlled scope.

Database fix is applied and live verified. Migration, tests, evidence and status are reconciled through owner-approved [PR #49](https://github.com/moveupwithmike/Teamtastic_Website/pull/49). The Git-sync readback rechecks installed function bodies, closed controls,3 verified batch credits and unchanged Ashley hashes; no database reapply or provider operation. No Website application-code deployment is required. To roll back behavior, keep the manual flag/batch off and restore the captured original queue from original-queue.sql; preserve audit tables/requests.
