# Local Git deployment guard — review before publication

**PASS for local configuration preparation. Not published, installed on Vercel or empirically tested against a remote deployment event.**

Baseline candidate: `c29e63b1603c36d0e6b28ce212b27191279e551e`. The only runtime configuration change is this addition to `vercel.json`:

```json
"git": {
  "deploymentEnabled": false
}
```

Vercel's [official Git configuration contract](https://vercel.com/docs/project-configuration/git-configuration#turning-off-all-automatic-deployments) documents boolean false as disabling automatic Git deployments for all branches. No branch pattern or production-only exception is used.

## Verification

- JSON parses, boolean false is exact, and the Git object has no permissive branch exceptions.
- Removing the inserted Git object restores every previous value. Removing its exact three-line insertion also restores the entire previous file byte-for-byte.
- The original three cron entries are unchanged: social-morning `10 12,13 * * *`, autopilot `10 11,12 * * *`, search-console `0 12 * * *`.
- **17 existing cron route tests passed in 3 files**, using mocks only. No schedule or endpoint was called live. Commands and resource readings are in `cron-guard.stage.json`; results in `cron-tests.json`.
- All 802 protected existing main source/test/SQL/configuration hashes from the prior candidate evidence remain unchanged. No application, dependency or test code changed. Its 1,550-test/full type/lint/Webpack evidence remains historical and hash-supported; those heavy checks are not claimed as freshly rerun for this small Vercel-only configuration change.
- Both status files received a dated local-only guard entry. No production findings or deferrals were closed.

Run `node docs/tracking/evidence/2026-12-17-local-deployment-guard/verify-config.cjs` from the checkout root to replay the offline configuration/schema/preservation check using the pinned schema snapshot.

## Schema limitation retained

The official schema snapshot was downloaded from `https://openapi.vercel.sh/vercel.json`; its hash and source are recorded. The first validator setup lacked Draft-04 registration. After registering the bundled metadata, full schema meta-validation revealed upstream numeric `exclusiveMinimum` fields in unused function-trigger definitions that conflict with its declared Draft-04 dialect. The failure occurs before validating either the old or new config. See `FULL_SCHEMA_COMPILATION.json` and `VALIDATOR_RECOVERY.json`.

No vendor schema was repaired and meta-schema checks were not disabled. The final verification retains every root constraint and the complete, unchanged official definitions for **both fields actually present**, `git` and `crons`, and rejects other root fields. That applicable schema validates successfully. This is complete coverage of this exact local configuration, **not** a claim that the full upstream schema compiled successfully or that a hosted build accepted it. Full schema and applicable schema snapshots are retained.

## Publication boundary

The last read-only dashboard observation showed Git connected, main tracked as Production, automatic domain assignment enabled, all unassigned branches tracked as Preview, and build behavior Automatic. Those hosted settings have not changed. The guard is currently local only.

Any separately authorized first push/PR and merged main head must contain this guard. Do not publish an unguarded intermediate branch/head, remove the guard afterward, or assume other branches that lack it are protected. This configuration does not cancel already queued/running deployments, block manual CLI/API actions, change existing cron jobs, disable business automation, or alter current live previews. No Vercel CLI build/deploy, hosted write or remote-trigger experiment was used.

Next: owner review and separate authorization of the guarded candidate publication workflow. Before any authorized remote step, refresh main and confirm the final guard-bearing head; verify Vercel did not start deployment after each permitted Git step. Keep the guard present until deployment is explicitly approved.

Stripe stays simulated; enrichment/outbound/social/Reddit/ad writes off; named prospects/tasks and production data untouched. Gameplay, game server and host dashboard excluded. No pushes, merges, deployments, activation or provider activity. Seven Phase 2 deferrals and five production safety findings remain OPEN.
