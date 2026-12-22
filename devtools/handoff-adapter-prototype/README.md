# Local-only reserved PostgreSQL driver prototype

This is test infrastructure, not a hosted adapter or worker configuration. It accepts only the existing verified owned PostgreSQL helper and uses real PostgreSQL wire protocol over an owned Docker pipe. No hosted URL or environment credential is accepted. Plaintext PostgreSQL is confined to that private local pipe; hosted TLS, endpoints, credentials and permissions remain unverified.

The Website dependency graph and deployed workers are unchanged. Postgres.js 4.3.0 is pinned in this folder's npm and Deno lockfiles. Installation: `npm ci --prefix devtools/handoff-adapter-prototype --ignore-scripts`. The exact driver was tested under Node and Deno.

Run from the repository root with an unused output path:

```
node devtools/handoff-adapter-prototype/verify.mjs NEW_LOCAL_OUTPUT.json
deno run --config=devtools/handoff-adapter-prototype/deno.json --frozen --cached-only --deny-net --allow-run=docker --allow-env --allow-read --allow-write devtools/handoff-adapter-prototype/verify.mjs NEW_LOCAL_OUTPUT.json
```

Use the accepted sanitized stage runner for recorded executions. Only the owned Website QA utility container is used; no Docker engine restart or shared database reset. The verifier creates an independent data directory/database, uses fictional @example.invalid contacts, a fake sender and existing server-role simulation, then verifies cleanup. Production-like classification/enabled values exist exclusively inside this private fixture to exercise the positive branch.

`schema-replay.sql` reproduces the captured relevant table/constraint/view/trigger surface with foreign-key dependency tables. It is NOT the entire shared application's schema. The dependency-only gameplay event constraint trigger is excluded under the gameplay restriction; no event rows or gameplay functions are executed. Original metadata is retained in schema-metadata.json. No SQL in this folder belongs in automatic migrations.

The new restricted local login is deliberately tested without broad privileges: legitimate classification access remains blocked. No role fallback, new security-definer helper or broad permission grant was added to cure that denial. It requires a separately reviewed least-privilege design before hosted implementation. The existing accepted shared coordinator/source and SQL review artifact are unchanged.

See docs/tracking/evidence/handoff-adapter-prototype/REPORT.md for results, failures, boundaries and the acceptance recommendation. No send/enrichment, hosted setup, push, merge or deployment approval is implied.
