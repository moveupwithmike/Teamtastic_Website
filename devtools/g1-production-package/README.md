# G1 offline production-package preparation and fictional tests

Review-only package: no connection/apply/publish function is provided. No runtime imports. Frozen CLI-named SQL lives in review-artifact, outside supabase/migrations. It has not been applied and is not authorized for application.

- snapshot.sql: fixed, bounded catalog-only projection used by preflight and both guards. No application table reads.
- package.mjs: baseline validation, exact one-privilege desired state, transaction renderer and offline receipt verifier. Retrieved metadata is SQL-literal escaped; dollar delimiters cannot be closed by source text.
- prepare.mjs: saved receipts to NEW output directory, offline only. The initial candidate.sql output is a review artifact; the retained CLI-generated filename is documented in its manifest. Never replace a reviewed hash silently.
- verify.mjs: explicit --fictional mode only; uses accepted local owned-cluster harness and labelled fictional leads. It rejects existing evidence paths, scrubs ephemeral passwords and cleans only token-owned resources.

Run locally with the existing approved QA utility container running and no production/provider environment:

```sh
node devtools/g1-production-package/verify.mjs --fictional /tmp/g1-package-new-evidence.json
```

This tests the production file's wrong-target refusal and the same renderer's success/failure logic against independent fictional metadata. It does not clone or certify hosted policy/trigger semantics. Test resources belong solely to the independent private cluster. No hosted SQL execution is performed by these modules.

Read docs/tracking/evidence/g1-production-preflight/README.md for results, exact candidate hash, incomplete release gates and scope restrictions. No hosted application, source publication or activation is authorized.
