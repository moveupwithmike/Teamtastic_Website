# Hosted restricted-login review package — BLOCKED

No file here belongs to automatic migrations or deployment. Nothing was applied hosted.

- preflight-identity.sql and preflight-catalog.sql: bounded BEGIN READ ONLY metadata/selected-control queries. No business function, HTTP request, queue contents, password or named-record reads.
- public-network-guard.sql: metadata-only blocker for inherited PUBLIC networking authority.
- build-review-package.py: deterministic offline generator from the saved hosted metadata and previously tested local SQL. No network, credentials, migration history or SQL execution.
- blocked-install.sql.review: exact dormant proposed SQL body, bound to the inspected installer/database/function/control baseline. It **must refuse** this hosted baseline at the PUBLIC network guard. It also retains an unconditional review hold; do not delete either guard to install. No password or LOGIN activation is included.
- quarantine.sql.review: proposed preserve-state rollback for a future installed baseline, not rehearsed/apply-approved. It changes only new-role access, no record deletion. Existing sessions require separately authorized drain; no generic backend termination is supplied.
- verify-network-guard.mjs: isolated fictional stand-ins only. Verifies PUBLIC inheritance and guard refusal/clean state. It does not install pg_net or call any HTTP function.

Generate reproducibly with `python3 devtools/hosted-restricted-login-review/build-review-package.py`. This overwrites only its two named generated local review outputs and does not apply SQL. The read-only metadata is sensitive operational evidence; don't add credentials to it.

The full package is NOT acceptance-tested or apply-ready. Local 50-case proof remains valid only within its captured privilege environment. Shared PUBLIC extension rights cannot be denied to just one role using NOINHERIT or a direct REVOKE. Resolving the pg_net dependency/privilege boundary needs a separate scope that preserves managed/system/game/webhook writers. No such change or alternate transport was implemented.

See docs/tracking/evidence/hosted-restricted-login-preflight/REPORT.md. Enrichment/sending and all other restrictions remain off; no push, merge, deployment, runtime adapter or worker changes.
