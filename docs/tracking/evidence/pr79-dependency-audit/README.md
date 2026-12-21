# PR #79 dependency audit remediation

The owner authorized fixing/testing the dependency audit blockers and updating status, with a report before merge. No merge, deployment or activation is authorized.

## Confirmed findings and minimal patch

The fresh baseline audit reports two vulnerable packages: high parse5 and moderate semver. Advisory references: https://github.com/advisories/GHSA-wp8c-jm64-5g84 and https://github.com/advisories/GHSA-rfgr-cjwv-66j6. The initial full CI had already passed all 1,619 Website tests and the database/Edge jobs, but failed its required audit. Strict types were not reached in that run.

`npm update parse5 semver --package-lock-only --ignore-scripts --no-fund --audit=false` changed exactly five lock entries: parse5 8.0.1 to 8.1.1, required entities 8.0.0 to 9.0.0, root semver 6.3.1 to 6.3.2 and two nested semver 7.x entries to 7.8.6. Existing patched semver copies stay unchanged. All changes are dev-only. Direct dependencies, package.json, runtime sources, workflows, audit thresholds, overrides, guard and crons are unchanged.

A previous node_modules symlink was unlinked, preserving its target. A clean `npm ci` installed this worktree's own dependencies and found zero vulnerabilities. All installed affected versions match the lock. Existing dependency integrity hashes remain enforced. npm emitted install-script allowlist warnings for existing core-js, fsevents and unrs-resolver; no new script approval or policy changes were made.

Verification receipts in this directory record the clean install and sequential Website checks with an allowlisted environment, bounded memory and resource readings. Provider credentials and production .env files are absent. No new behavioral test mirrors package version strings; the full existing regressions exercise the affected parser/test/lint tooling.

## Status reconciliation and restrictions

The separately approved G1 permission removal has already been applied and independently verified. Its exact original application receipt is included without reapplying SQL. Historical pending-G1 receipts remain historical. This task changes no production data or configuration.

PR #79 stays draft and unmerged. Enrichment, sending, social publishing, Reddit/ad writes and scheduler activation remain off; Stripe simulated. Named contacts/tasks, Ashley, Gmail, gameplay/server/host remain untouched. Seven deferrals and five original production findings remain open. The Git deployment guard is unchanged. No deployment or activation command is used.

## Final local result

PASS: clean install, lint (one existing image warning), normal types, all 1,619 tests across 145 files, npm audit (zero vulnerabilities), configured strict types and Webpack build. Fresh CI on the updated PR remains a separate required gate. No application source, configuration, workflow, guard or cron changes. Existing Node deprecation/no-build-cache messages and npm install-script warnings are retained; none required weakening verification.

## Fresh GitHub verification

All three required checks passed on 69c6b0f17277c7a9e273b63d3496d6b4406bad57: check (includes audit and strict types), database-regression and edge-functions-typecheck. Full final receipt retained. Vercel before/after shows no new deployment. PR remains draft/open/unmerged. This final receipt and status reconciliation are preserved locally without triggering another identical CI run; the tested fix itself is pushed to PR #79.
