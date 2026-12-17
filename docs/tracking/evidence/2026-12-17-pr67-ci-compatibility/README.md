# PR #67 — frozen-lock URL spelling compatibility

The first authorized PR run passed `check` and `database-regression`. `edge-functions-typecheck` completed its function type-check phase but failed its test phase because the Linux CI graph requested two URL-encoded redirect spellings (`%5E`) not present in the frozen test lock. The earlier local graph used literal `^`. Both spellings resolve to the same already-pinned Phoenix 0.4.5 and iceberg-js 0.8.1 artifacts.

This repair adds only those two observed redirect keys to `supabase/tests/deno.lock`. Every existing remote/JSR/npm checksum, package version, production function, function/root lock and deployment guard remains unchanged. Frozen verification stays required. No assertion, integrity check, certificate check or GitHub protection is weakened.

The exact repaired npm test command passed **328 tests / 33 files** from a new owned cold dependency cache; the cache was removed and read back absent. `REPAIR.json`, `LOCAL_TESTS.json`, and the preserved first failure record contain the evidence. This local result is not a claim that the subsequent GitHub run passed; that must be checked on the newly pushed head.

This is a narrowly scoped correction needed to complete the user-authorized guarded draft-PR/check workflow. No merge, production deployment or activation is authorized. All existing operational restrictions, seven deferrals and five production safety findings remain unchanged. Vercel deployment absence must be verified for both published candidate heads.
