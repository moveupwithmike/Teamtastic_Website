# Subject attribution boundary

Current prepared implementation:

- Exactly four approved subject entries, with immutable proposed UUIDs, explicit V2 version and a four-entry count guard. No automatic subject creation.
- Default deterministic assignment by saved prospect ID. Repeated body alternatives keep the subject stable; a requested approved change is explicit and logged in returned metadata.
- A full four-sample assignment register is retained as review evidence, with actual proposed entry UUIDs and subject text/version. Each entry is marked preview-only and not persisted in the live application database.
- No delivery or positive-engagement rate exists: sending is off. Previewing must never increase delivered/sent/open/reply denominators.

Still required before a future sending beta:

- A persistent live assignment/history store or immutable fields attached to an approved saved draft. This has not been implemented or deployed in this scoped preview update.
- Preserve approved subject text, subject UUID, wording version, prospect ID and later provider receipt on the delivered message. Record explicit reassignment as a revision, not silent replacement.
- Attribute verified replies to delivered messages and keep all opt-outs/negative replies distinct from positive engagement. Define an owner-approved positive-engagement classification before reporting that rate.
- If the approved subject library expands, create a reviewed wording/library version. Do not rehash already assigned prospects silently or compare unlike versions.

The owner can review the four subject/body combinations now without enabling outbound, campaigns, paid enrichment or automatic analytics.
