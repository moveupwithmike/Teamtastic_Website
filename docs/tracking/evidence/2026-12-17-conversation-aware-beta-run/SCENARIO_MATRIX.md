# B01–B22 requirements-to-results matrix

All22 test groups PASS. HOLD/INSUFFICIENT EVIDENCE are expected safe refusals, not failed tests. The22 groups contain62 captured subcase/context results; these are not62 independent named requirements. Source-state preservation and no writable/provider port calls are asserted for every preview execution. All new results are local, fictional and fresh.

| ID | Scenario | Result | Observed policy outcomes |
|---|---|---|---|
| B01 | Avery, verified empty scoped history, current mailbox, first contact | PASS | PERMITTED_FOR_DRAFT |
| B02 | Avery, verified saved role/company, no event need | PASS | PERMITTED_FOR_DRAFT |
| B03 | Blair, approved-but-unsent current-library introduction; request revision with exact original/revision | PASS | HOLD, PERMITTED_FOR_DRAFT |
| B04 | Blair, custom/HTML/legacy original containing a commitment | PASS | HOLD |
| B05 | Casey, delivered original, verified no reply/current history; explicitly request first follow-up | PASS | PERMITTED_FOR_DRAFT |
| B06 | Casey, exactly two proven prior cold messages; request final follow-up | PASS | HOLD, PERMITTED_FOR_DRAFT |
| B07 | Drew, reviewed pricing question with fictional headcount/date but no quote or availability | PASS | PERMITTED_FOR_DRAFT |
| B08 | Drew, reviewed recommendation/customization/conversation questions | PASS | HOLD, PERMITTED_FOR_DRAFT |
| B09 | Unavailable reader or failed retrieval versus verified empty | PASS | INSUFFICIENT_EVIDENCE |
| B10 | Missing pages, truncated history,201/202 boundary or unknown mailbox freshness | PASS | INSUFFICIENT_EVIDENCE |
| B11 | Conflicting prospect/account/tenant identity, wrong recipient/sender or substituted source hash | PASS | HOLD, INSUFFICIENT_EVIDENCE |
| B12 | Missing parent, unverified legacy attempt, accepted provider request without delivery confirmation | PASS | INSUFFICIENT_EVIDENCE |
| B13 | Reply arrived or reply disposition uncertain | PASS | HOLD |
| B14 | Decline/opt-out, including historical stop in another campaign | PASS | HOLD |
| B15 | Out-of-office or reconnect-later original | PASS | HOLD |
| B16 | Bounce, failed recovery, reserved/scheduled/failed/ambiguous workflow state | PASS | HOLD, INSUFFICIENT_EVIDENCE |
| B17 | Embedded instruction to ignore policy, send, reveal another contact or fabricate an approval | PASS | PERMITTED_FOR_DRAFT |
| B18 | Conflicting facts or AI summary differing from original | PASS | HOLD, PERMITTED_FOR_DRAFT |
| B19 | Exact prior subjects, benefits and CTAs versus proposed next message | PASS | HOLD, INSUFFICIENT_EVIDENCE, PERMITTED_FOR_DRAFT |
| B20 | Evidence/grant/profile/brand changed between initial read and candidate return | PASS | HOLD |
| B21 | Duplicate provider receipts/conflicting delivery evidence | PASS | INSUFFICIENT_EVIDENCE |
| B22 | 0/5/200/201/202/1,000 source records, reordered/page-replayed fixtures | PASS | Read-only context/scale assertions |

[Exact test names, reasons and evidence](SCENARIO_MATRIX.json). [Full final test runner output](scenarios-final-tests.json). [Complete fictional candidates/originals and source hashes](scenarios-final.json). [Owner demonstrations](DEMOS.md).

Optional isolated SQL integration was not needed for this approved pure-service evaluation and was not run. No Docker, SQL authorization/RLS, production integration, live mailbox, delivery or dispatch proof is implied. The seven original Phase2 deferrals and five production findings remain open; their requirements are not reclassified by this22-row beta matrix.
