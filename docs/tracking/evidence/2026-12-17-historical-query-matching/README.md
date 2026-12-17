# Historical landing-page tracking-query mismatch — local fix review

**PASS for local repair and rollback. Not pushed, merged, deployed or applied to production. M20 remains Partial overall.**

## Exact behavior

The existing report joined landing-page strings literally, splitting inquiries such as `/game-show?utm_source=google` from `/game-show` visits/costs. The proposed private `website_roi_page_key(text)` helper derives a **read-time report key** for visits and inquiries when their query contains only explicitly recognized tracking tags. It preserves path case/trailing slash and never updates the original page or UTM fields.

Recognized keys: utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id, gclid, dclid, gbraid, wbraid, msclkid, fbclid. Query values do not become executable instructions or overwrite separately recorded source/campaign fields. Functional/unknown/encoded keys, fragments, absolute/foreign URLs, ambiguous paths and malformed or oversized queries remain unchanged and separate for review. Processing is bounded to 2,048 characters and 32 parameters; unsupported input is retained, not guessed or silently discarded.

**Cost keys stay unchanged.** Historical query-bearing cost records are not normalized, merged, deleted or allocated automatically. This avoids counting an uncertain old cost twice alongside a canonical entry. The currently published exact-path cost form remains unchanged and continues to reject `all`, URLs and queries.

`get_lead_source_roi(integer)` changes only its two visit/inquiry page-key expressions and adds policy/version/count metadata. Date limits, production/QA filters, first-prospect ranking, payment/call/proposal signals, cost aggregation and ratios are otherwise source-identical. Same-session variants of the same page are counted once; repeat inquiries remain inquiries, while prospect revenue remains counted once.

The Website adds a short explanation **only when** the report confirms `tracking_only_v1`. Old/missing/unknown metadata does not display a false normalization claim. The explanation states that originals/cost keys are unchanged and other queries remain separate.

## Verification and safety

| Check | Fresh result |
|---|---|
| Isolated SQL assertions (including replay) | **103 PASS** |
| Full Website tests | **1,587 PASS / 143 files** |
| Normal/configured-strict types | Both PASS |
| Website lint | PASS, zero errors; existing unrelated image warning retained |
| Supported Webpack production build | PASS |
| Script syntax, source-scope comparison | PASS |
| Candidate replay, exact manual rollback, transaction rollback | PASS |
| Original rows and existing permission preservation | PASS |
| Anonymous/authenticated denial; server access | PASS |
| Disposable-resource cleanup | PASS |

The SQL harness reproduces the old defect before applying the candidate: the plain page originally sees one inquiry. Candidate tests then see three matching inquiries and two distinct sessions, USD 100 exact-page cost, CPL 33.33 and USD 600 prospect revenue counted once (ROAS 6). A separate campaign's USD 20 remains separate. A legacy USD 30 query-cost record stays explicitly unmatched. Total ledger cost remains USD 150 exactly once. Functional queries do not collapse; QA/unclassified inquiries and old/unclassified payments remain excluded. These are fictional fixture values, not actual business results.

The helper is immutable, invoker, empty search path and server-only execute. Existing report signature/ACL and invoker model remain unchanged. No public table, RLS policy, sender, provider, scheduler or production permission was changed. Both positive server reads and real negative role execution were tested.

A cached PostgreSQL 17 image ran with **no network, no exposed ports, one CPU and 384 MiB memory cap**. Sampled database memory stayed below 64 MiB. Heavy stages ran sequentially. The reproducible harness removes only its labelled owned container; final inspection shows none remaining. No production fixtures or cleanup were needed. Initial sandbox denial on Docker inspection was resolved with local Docker access; no database test was skipped or asserted passed on denial.

## Existing-data projection, without deployment

A read-only live projection at 22:49 UTC found **all three affected historical report keys (eleven inquiries)** eligible for the proposed tracking-only rule and matching existing normalized visit dimensions. This is a projected coverage check, not execution of the new production function or a positive-spend proof.

Fresh before/after readbacks match for original page/UTM fields on existing leads created before the fixed 22:32:02 UTC cutoff, the empty cost ledger, controls and Gmail incident/task. The production ROI definition is still hash `23dd5e0dfaba81314718515b1a81b526`; **the new helper does not exist in production**. No original evidence was exported into fixtures or rewritten. The test database contains fictional rows only.

## Publication scope and recovery

Runtime: one local migration, `20261217224340_normalize_website_roi_tracking_pages.sql`, containing the private helper and revised existing report; one Website ROI page explanation. Support: existing Office test addition, fictional SQL fixture/regression files and `scripts/test-roi-tracking-pages.sh`.

The proposed database migration needs explicit publication approval. No backfill/table update is required. The Website explanation is compatible before/after the database change because it is version-gated. Any future Website release must preserve the current live source baseline and guard; do not publish unrelated inactive foundation source.

[Exact manual rollback](ROLLBACK.sql) first restores the original reader, then removes the helper. Both this rollback and transaction rollback were executed locally, verifying original function/ACL/row hashes. If the old reader is restored, the new Website explanation automatically hides because the metadata version is absent.

Remaining review-only cases: functional/unknown queries, fragments/absolute URLs and existing query-cost keys; no guessing of their meaning or allocation. Actual campaign costs/mappings/outcomes and positive business ROI remain unverified. A local PASS does not establish actual cost return or authorize production changes.

Guard/crons unchanged; Stripe simulated; enrichment/outbound/social/Reddit/ad writes/monitor off. Gmail incident/task and named records unchanged. Gameplay/server/host untouched. Seven deferrals and five production safety findings remain OPEN. Business providers were not called. No push, merge, deployment or live database change.

[Structured checks, file hashes and preservation evidence](verification.json). Readable logs normalize trailing whitespace; `.original.gz` retain exact bytes. Reproduce locally with `bash scripts/test-roi-tracking-pages.sh` (requires Docker and the cached image). Documentation consulted: [Supabase database functions](https://supabase.com/docs/guides/database/functions), plus installed Next.js guidance for the unchanged server-action boundary.

Stop at publication review.
