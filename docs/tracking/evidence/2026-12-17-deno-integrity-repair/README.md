# Deno test dependency integrity repair — local review

**PASS for the local repair and affected Edge test phase. Not published. The historical remote CI run remains failed; a future authorized PR must obtain fresh required checks.**

Baseline guarded candidate: `2ea5f403e15c21a96124125e6ef012a991488484`.

## Finding and attribution

The main CI job [154366819151](https://github.com/moveupwithmike/Teamtastic_Website/actions/runs/50071185401/job/154366819151) reported a remote integrity failure for `https://esm.sh/tslib@2.8.1/denonext/tslib.mjs`: locked SHA-256 `c38da5dd6da6281964435002ce204cd586634fe3bdfb24a0ee116f48cf3292e9`, downloaded SHA-256 `ebce3cd5facb654623020337f867b426ba95f71596ba87acc9e6c6f4e55905ca`.

Fresh local downloads, including requests with local/other Deno user agents, matched the existing locked hash. A completely cold original frozen test replay passed all 328 tests. **The original failure is not currently reproducible locally.** Original CI response bytes were not retained, so whether the historical difference came from the CDN, cache or another transport layer is unconfirmed. No security compromise, specific CDN rebuild or stale-cache root cause is asserted. The current lock hash was not blindly replaced, deleted or disabled.

## Narrow repair

Only three test-configuration files change:

1. `supabase/tests/deno.json`: an explicit test-only import map resolves that exact failing CDN specifier to **`npm:tslib@2.8.1`**, with an isolated test lockfile and `nodeModulesDir: none`.
2. `supabase/tests/deno.lock`: records the exact canonical npm release's SHA-512 integrity alongside all existing remote/JSR hashes unchanged. It is a dedicated test lock; the original root lock remains byte-identical. The old CDN hash remains preserved as an unused historical entry rather than being silently blessed or replaced.
3. `package.json`: `test:edge` explicitly selects that test config and requires **`--frozen`**. The existing env/read-only permissions remain; no runtime network/write permission is added. No other script, application dependency or package-lock entry changes.

The npm tarball was downloaded independently from the official registry, SHA-512 checked against registry metadata, and its manifest/version/exports inspected. See `NPM_PROVENANCE.json`. The final Deno graph contains 70 modules and resolves tslib through the npm package, with no executable module at the failing CDN tslib URL. See `FINAL_GRAPH.json`.

This removes the observed failing artifact from the CI test dependency path without changing version or accepting unexplained content. It does not rewrite the Website's deployed Edge function imports, function locks or provider behavior. No production function, gameplay, game server or host dashboard code changes. The pre-existing CI type-check command is unchanged; no new integrity-bypass flag is introduced or used in this repair's verification. This task verifies the affected test phase, not a fresh remote run of the entire CI job or all function entrypoint checks.

## Verification results

Deno **2.9.5**, Node **24.24.0** for the npm script. Tests ran sequentially in owned disposable dependency caches with no business-provider credentials supplied and no runtime network/write permissions. Public registry/CDN fetches are dependency acquisition only, not business-provider actions.

| Verification | Result | Evidence |
|---|---|---|
| Original frozen cold replay | 328 passed / 33 files; original mismatch not reproduced | `before-cold.log`, `before-cold.json` |
| Canonical npm tarball integrity | SHA-512 matches exact registry release | `NPM_PROVENANCE.json` |
| Final repaired exact npm Edge script, cold cache | **328 passed / 33 files; 0 failed**, test lock unchanged | `edge-final-cold.log`, `.json` |
| Final repaired cached-only frozen replay | **328 passed / 33 files; 0 failed**, test lock unchanged | `edge-final-cached.log`, `.json` |
| Deliberately wrong canonical package checksum | Rejected before test execution | `tampered-integrity.log`, `TAMPER_REJECTION.json` |
| Missing canonical lock entry, frozen/cached-only | Rejected; disposable lock not rewritten | `frozen-missing.log`, `FROZEN_REJECTION.json` |
| Runtime/source/control boundaries | 801 protected existing files unchanged; package changes limited to Edge test command; root/package/function locks and guard/cron bytes unchanged | `FINAL_INTEGRITY.json` |
| Disposable caches/fixtures | Five positively identified owned paths removed and read back absent | `CLEANUP.json` |

Test counts overlap and are not added. Deno's normal test type checking remained enabled. No `--no-lock`, `--no-check`, certificate exception, modified checksum acceptance, retry-based PASS or relaxed assertion was used. No frozen flag was removed from the final test command.

An initial negative-test helper used `--cached-only` with `deno cache`, which this Deno version rejects before loading a graph. That failed probe is retained in `frozen-missing-run1.log` / `FROZEN_REJECTION.run1.json` and is not counted as an integrity success. The probe was corrected to the supported `deno test --no-run --cached-only --frozen`; the same missing-entry rejection assertion then passed. An intermediate pin-resolution trial used the root lock; its change was restored exactly, and final cold/cached results use only the dedicated test lock.

The earlier Website 1,550-test, type, lint and Webpack evidence remains historical under unchanged application/dependency hashes, not a fresh run. No runtime or build dependency changed to warrant repeating those unrelated heavy stages. Package-lock stays unchanged because no npm application dependency changed.

## Remaining gate

Local test-only repair: **PASS**. Exact historical transport/cache attribution remains **unconfirmed**, not a falsely closed incident. GitHub's required `check`, `database-regression` and `edge-functions-typecheck` must still pass on any eventual guarded PR. No remote workflow was rerun, and the old failed main job has not been changed or bypassed. A green local result is not merge authorization.

The Git deployment guard remains `false` and all three cron entries remain unchanged. Hosted Vercel settings remain untouched. All seven Phase 2 deferrals and five production safety findings remain OPEN. Stripe simulated; enrichment/outbound/social/Reddit/ad writes off; no named-record, task, production-data, provider, schedule or activation changes. No push, merge, deployment or unrelated phase work.

[Official Deno dependency/lock documentation](https://docs.deno.com/runtime/packages/) supports frozen verification; local negative tests independently demonstrate enforcement. Replay offline source boundaries with `node docs/tracking/evidence/2026-12-17-deno-integrity-repair/verify-integrity.cjs`; use `npm run test:edge` for the repaired full test phase.

Readable terminal logs have display-only whitespace normalized; exact original bytes are retained in hashed `.original.gz` archives indexed by `LOSSLESS_LOG_ARCHIVES.json`.
