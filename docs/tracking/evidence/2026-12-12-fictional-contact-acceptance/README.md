# Fictional contact acceptance — December 12, 2026

**The four requested scenarios pass within the tested scope.** Five clearly labelled fictional contacts and two fictional companies were created as reusable test data. No fictitious lead was added to the live contact list.

| Fictional contact | What we tested | Result |
| --- | --- | --- |
| Avery Fictional Goodfit | Relevant company and employee-experience role | Actual scorer returned 60: company35 + role25; no interest/signal points. Lookup and approved introduction/alternative passed in isolated replay. |
| Blair Fictional Poorfit | One-person company and student role | Score 5; stayed researching rather than qualified. Lookup showed saved facts honestly, without inventing needs or interest. A read-only preview remains allowed; it approves no sending. Explicit disqualification blocks previews. |
| Casey Fictional Missing | No email, role or company | Scorer refused with missing_email and left score unknown. Lookup showed missing/unavailable fields, not invented zeros. A generic unsaved preview invented no company. This contact is not ready for delivery. |
| Jordan Fictional North and Jordan Fictional South | Same first name, different people/companies | First-name lookup and introduction were held for an exact ID. Each exact ID resolved to its own saved identity/company. |

## What ran

1. **Actual installed database scorer:** inspected current function and triggers first, then created two fictional companies/five fictional prospects classified test_qa inside one BEGIN/ROLLBACK transaction. Called the normal scoring function as service_role. Checked exact scores, missing-email refusal, zero fake intent/signals, four history rows, zero messages/tasks/outreach drafts and unchanged live sales totals. Rolled everything back.
2. **Actual Website server functions in an isolated replay:** used the same labelled dataset, recorded backend score results and the current 27-entry approved brand snapshot. Called askEddie, the saved-contact lookup and preview helpers with a controlled in-memory database. Positive research classification existed only in memory. Explicitly tested the actual test_qa classification too: all five are blocked from normal lookup and preview. No live QA gates were changed.
3. **Regression checks:** 13 focused tests and the complete 1,135-test suite across 128 files passed. Standard/strict types and scoped lint passed. No runtime code changed, so no separate application build/deployment is needed for this test-only change.
4. **Final readback:** all original Ashley/contact/company/task/configuration/voice hashes and record counts match. Ashley's task remains open. Zero fictional prospects, companies, classifications or scoring history remain in the database. No cleanup deletion or sign-in was needed.

## What this proves—and its limits

These checks verify scoring, saved-name/ID lookup, missing information, draft copy, ambiguity handling and QA isolation. They are not a live browser walkthrough with five published contacts. Production intentionally hides QA contacts; promoting fictional contacts merely to make them visible would defeat that safeguard.

A poor score does not prohibit looking at unsaved copy. Neither a score nor a preview approves outreach. Missing-email records can preview generic language, but cannot be treated as deliverable contacts. No provider lookup, model call, email, payment or game execution occurred.

The first transaction setup supplied a generated email_normalized value and was correctly rejected. The second reused a unique classification correlation ID and was also rejected. Both attempts left zero fixtures; the corrected script lets the database normalize email and uses unique IDs. These were fixture-script corrections, not production-code defects.

## Review and repeat

The source dataset is [eddy-fictional-contacts.json](../../../../src/test/fixtures/eddy-fictional-contacts.json). [Actual rollback scores](scoring-results.json), [lookup/preview output](workflow-results.json), [safety readback](safety-readback.json) and [verification summary](verification.json) distinguish backend proof from isolated replay. The reusable test is eddie-fictional-acceptance.test.js. Capturing fresh offline outputs uses EDDY_CAPTURE_FICTIONAL_TESTS=1 with that test; it never connects to the live database. The reviewed rollback-scoring.sql is separate and must remain transaction-only.

All restrictions remain unchanged. Owner acceptance of Ashley and preference for her second preview remain recorded; her task is not completed. No new automatic acquisition or marketing activation is approved by these results.
