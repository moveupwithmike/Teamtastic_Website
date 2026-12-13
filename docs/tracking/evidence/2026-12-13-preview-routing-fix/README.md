# Preview routing fix — December 13, 2026

**Fixed and tested locally. Not pushed, merged or deployed. Live behavior remains the earlier version pending owner publication approval.**

The owner-acceptance test found that “Preview a corporate introduction email for Alina Pakhucha at Valor Software…” missed the guarded email path. Eddy fell through to generic model context and incorrectly claimed her saved email was unavailable. Equivalent “Draft…” requests worked.

## Change

The existing preview composer now recognizes Preview alongside Draft/Write/Compose. It still resolves the exact saved identity/classification and approved brand library before producing chat-only copy. No model text enters that copy, no task/record is changed and no action token or sending approval is returned.

The surrounding guards recognize the same word: Preview a saved/existing email remains a display request; Don't/Do not preview remains a non-generation request; Preview a reply/response/follow-up still requires verified conversation context. Alternative previews retain the previously resolved identity; ambiguous contacts hold before any generic model can choose a person.

## Verification

12 added isolated-mock regressions;8 failed before the runtime fix and all pass after it. They include the exact owner-acceptance wording for Alina, Ngoc and Ashley, model-not-called and no DB mutations/RPC assertions, personalization continuation, stored/negated requests, reply context and ambiguous identities. No live contact or task was used as a mutable test fixture.

95 focused tests/3files and1153 full Website tests/129files pass. Production Webpack build, standard/strict types and lint pass (zero errors; one pre-existing unrelated img warning). Logs and source digests accompany this report.

Fresh before/after live reads show identical Alina/Ngoc/Ashley contact, company and task hashes; all3 tasks open. Complete system configuration hash is identical and restricted controls remain off. No live enquiry, enrichment, outreach, social/Reddit/ad write, Stripe, gameplay/server/Host change occurred.

## Remaining step

After owner publication approval: publish only this Website fix/evidence package and verify Preview-leading requests and alternatives in the live Office without saving/sending or completing any task. Current preparation does not certify live fixed behavior or owner suitability/content acceptance.
