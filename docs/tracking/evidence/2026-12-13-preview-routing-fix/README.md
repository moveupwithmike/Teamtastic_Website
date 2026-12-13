# Preview routing fix — December 13, 2026

**Published in [PR #51](https://github.com/moveupwithmike/Teamtastic_Website/pull/51) and verified live at runtime cf09d278.** Original preparation logs below remain historical.

The owner-acceptance test found that “Preview a corporate introduction email for Alina Pakhucha at Valor Software…” missed the guarded email path. Eddy fell through to generic model context and incorrectly claimed her saved email was unavailable. Equivalent “Draft…” requests worked.

## Change

The existing preview composer now recognizes Preview alongside Draft/Write/Compose. It still resolves the exact saved identity/classification and approved brand library before producing chat-only copy. No model text enters that copy, no task/record is changed and no action token or sending approval is returned.

The surrounding guards recognize the same word: Preview a saved/existing email remains a display request; Don't/Do not preview remains a non-generation request; Preview a reply/response/follow-up still requires verified conversation context. Alternative previews retain the previously resolved identity; ambiguous contacts hold before any generic model can choose a person.

## Verification

12 added isolated-mock regressions;8 failed before the runtime fix and all pass after it. They include the exact owner-acceptance wording for Alina, Ngoc and Ashley, model-not-called and no DB mutations/RPC assertions, personalization continuation, stored/negated requests, reply context and ambiguous identities. No live contact or task was used as a mutable test fixture.

95 focused tests/3files and1153 full Website tests/129files pass. Production Webpack build, standard/strict types and lint pass (zero errors; one pre-existing unrelated img warning). Logs and source digests accompany this report.

Fresh before/after live reads show identical Alina/Ngoc/Ashley contact, company and task hashes; all3 tasks open. Complete system configuration hash is identical and restricted controls remain off. No live enquiry, enrichment, outreach, social/Reddit/ad write, Stripe, gameplay/server/Host change occurred.

## Live release verification

Both Alina/Valor and Ngoc/Anju passed the original Preview-leading request and subsequent personalization alternative in signed-in production Office. Correct saved names/companies and approved brand wording appeared with the human-review/no-save/no-send notice; the earlier missing-email claim did not recur. No Confirm action buttons. [Observed wording](live-transcript.md) and [release/safety proof](release-verification.json).

PR and main CI passed; Production deployment matches runtime cf09d278. Before/after all3 contacts/companies/tasks and complete system configuration hashes are identical. All3 tasks remain open; messages/outreach drafts stay0 and enrichment request count stays4. No provider or setting changes. Owner suitability/content approval remains the next step; this release does not complete tasks or approve outreach.
