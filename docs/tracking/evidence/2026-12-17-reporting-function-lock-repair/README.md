# Reporting/Gmail function dependency-lock repair — December 17, 2026

**PASS for the local lock repair and previously blocked verification. Not published, pushed, merged, deployed or activated.** This supersedes the dependency-lock blocker in the [earlier scoped repair report](../2026-12-17-reporting-gmail-recovery/README.md), whose original failed logs remain preserved.

Base: local source/evidence commit `457fc02e4da4d6ac52ad9ccb72a68ce31bc13d98` on `codex/reporting-gmail-recovery-20261217`. Main remains `48076ed531512d0362ec23566845a615f763c366`.

## Cause and exact repair

The Gmail and marketing-sync locks recorded one remote module (the pinned Supabase entry module) but omitted eleven transitive remote modules and the redirect mappings required for the complete graph. Their existing JSR/npm resolutions were complete and remain unchanged. The diagnostic worker had no function lock. These were missing lock records, not a demonstrated runtime authorization defect or a reason to change credentials.

| Function | Change | Frozen entrypoint verification |
|---|---|---|
| `ingest-gmail-replies` | Complete existing lock: 1 → 12 remote checksums, four plain/encoded redirect aliases | PASS |
| `sync-marketing-performance` | Same missing graph records; all prior pins/checksums retained | PASS |
| `check-website-provider-access` | Add its own complete remote dependency lock | PASS |

Existing versions and checksum values were not replaced or removed. All twelve remote checksums exactly match the accepted test lock, including the original Supabase and tslib hashes. Plain and percent-encoded redirect aliases resolve to the same exact pinned Phoenix/iceberg artifacts already recorded in the accepted test graph. No import, runtime source, npm dependency manifest, test lock, root lock, workflow or function configuration changed. This records the current verified graph; it does not reconstruct every unknown historical deployed transitive resolution or certify all other repository function locks.

Candidate generation occurred only in owned `/tmp` lock copies, using cached dependencies and normal lock-generation mode (`--frozen=false`). Existing recorded checksums remained enforced. That generation step is explicitly not reported as the frozen verification. Every final acceptance/negative test used `--frozen`; no integrity-bypass flag, checksum replacement or network exception was used. No business provider connection or function execution occurred.

## Verification

| Check | Result | Evidence |
|---|---|---|
| Prior existing pins/checksums preserved, accepted remote-hash comparison | PASS for all three locks | `LOCK_COMPARISON.json` |
| Three complete function entrypoints using their own default-discovered locks | 3 PASS | `FROZEN_RESULTS.json`, `*-frozen.log` |
| Deliberately wrong Supabase checksum, temporary copy | Correctly rejected with integrity error, exit 10 | `NEGATIVE_RESULTS.json`, `tampered-checksum.log` |
| Deliberately missing Supabase entry, temporary copy | Correctly rejected as out-of-date frozen lock, exit 1 | `NEGATIVE_RESULTS.json`, `missing-entry.log` |
| Complete Edge regression suite | 341 PASS / 34 files | `edge-regression.log` |
| Runtime source, Website, test suite/lock, migrations, package manifests, CI, deployment guard | Identical to previous verified commit | `INTEGRITY.json` |
| Git whitespace and evidence/archive hashes | PASS | Final local integrity check |

Entrypoint command, run separately from each function directory:

```sh
deno test --no-run --cached-only --frozen --node-modules-dir=none index.ts
```

`--no-run` type-checks/caches the complete entrypoint but never starts its handler or server. The three original blocked verification targets now pass without weakening lock enforcement. The full Edge suite used the existing frozen test configuration, no runtime network permission, and fictional provider/database doubles.

The previous 1,550 Website tests, normal/configured-strict types, Website lint/high audit gate and Webpack build are reused from `457fc02` because all their source, dependency manifests, test inputs and configuration remain unchanged. They were **not rerun or relabelled fresh** for this lock-only follow-up. Three existing explicit-any Deno lint findings, the Website image warning and moderate semver advisory remain separately recorded; they are not repaired or hidden by a lock update. No new database test was needed: no database code or production data changed.

Raw logs are retained in `.original.gz` archives indexed by `LOSSLESS_LOGS.json`; readable logs normalize line endings/trailing whitespace. Original blocked results remain in the prior evidence directory. Only owned temporary lock/test copies are removed after archiving; shared dependency caches and other worktrees are untouched.

## Current operational status and next decisions

- **The function-lock verification blocker is resolved locally.** The reporting/Gmail candidate is ready for owner publication review within this scoped verification, with the recorded maintenance warnings still visible. No remote CI run or live verification is claimed.
- **Google Ads still has the saved 403 failure.** The pending safe diagnostic code must be published and a read-only diagnostic explicitly permitted before its actual provider cause can be investigated. No access/billing/scope change is inferred as a fix.
- **Gmail polling recovery remains evidenced by the prior read-only snapshot.** Its historical incident remains open, and resolving it would complete its linked owner task. No incident or task update has occurred. A separate owner decision remains necessary under the production-data restrictions.
- The deployment guard remains `git.deploymentEnabled=false`, with the exact three cron entries unchanged. Stripe remains simulated. Enrichment, outbound, social publishing, Reddit, ad writes and automatic ad monitoring remain off; no control was read or changed in this offline follow-up.
- No production request, provider request, real payment, scheduled action, named-record modification, gameplay, game server or host dashboard work occurred. Seven Phase 2 deferrals and five production findings remain OPEN. No phase progression or activation authorization is implied.

Stop at owner review before publishing.
