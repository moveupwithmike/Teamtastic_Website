# Isolated G1 permission regression

Local fictional PostgreSQL fixture only. This is not a production migration or an app runtime import. The only privilege removal under test is authenticated TRUNCATE on public.leads. The candidate refuses non-fixture databases and unexpected alternate privilege paths; ordinary CRUD and service-role grants stay intact.

Run from this worktree with the existing approved QA Docker container running, no production/provider environment, and a new evidence filename:

```sh
node devtools/g1-leads-truncate/verify.mjs --fictional /tmp/g1-new-evidence.json
```

The reused owned-cluster harness validates the local Docker context/socket, creates a fresh independent SCRAM PostgreSQL cluster and fictional database, and removes only its token-identified resources in finally. It does not install the historical application schema. Tests create ten labelled fictional leads and synthetic actor roles; before-change truncation is rolled back. All clusters/databases/roles are disposable. Existing evidence paths are refused. Review cleanup receipt; do not remove unrelated resources if cleanup fails.

Accepted scope and results: docs/tracking/evidence/g1-isolated-fix/README.md. No hosted use, rollout or provider activation is authorized.
