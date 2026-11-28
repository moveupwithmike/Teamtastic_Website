# Website Git reconciliation — November 27, 2026

The user selected **match the live Website and preserve extra edits separately**. This source sync records the deployed weekly Website fixes, regression tests, existing migration SQL and assessment evidence. It is not a new full-system acceptance test.

## Source boundaries

- Live baseline: `dpl_Do4BwyZadzmKT1iTC7UR58Hnp4Zq` (`www.teamtastic.events`). Its preserved release export was compared byte-for-byte with all inventoried Website application files.
- The unpublished About Michael page, comparison page, FAQ/navigation/schema additions and two campaign changes are preserved on local branch `preserved/website-unpublished-20261127`. They are absent from main. The removed one-time reporting authorization helper and its test are also preserved there; that helper must not be deployed again.
- All 17 inspected Edge worker entrypoints and handlers match the live retrieved source. Their historical deployed bundles contain multiple versions of shared runtime, campaign and Google Ads helpers. Main retains the current tested shared helpers. The per-worker hashes in the backend comparison record that drift honestly; this sync does not redeploy or claim byte equality of every historical bundle.
- Twenty-six prepared migration timestamps differed from the applied database history. Stored applied statements were read and normalized SQL equality was verified before correcting the local filenames. No database migration, access rule or schedule is applied by this sync. The identifier map preserves the original names used in older evidence.
- The game repository and Host dashboard are untouched. Existing client-side fixes remain on their separate repository's main.

## Evidence preservation

The full original Git-visible working state is backed up locally at `/private/tmp/eddy-website-sync-20261127/working-tree-before.tar.gz` (including the original patches). Four approximately 43 MB historical patches contain large generated client dashboard payloads. They are preserved losslessly as `.patch.gz` files rather than expanded diffs. `compressed-evidence.json` records their uncompressed SHA-256 hashes and exact sizes. `gzip -dc path.patch.gz` recovers the exact original patch. Updated links point to those compressed originals; no patch content was edited.

Archived QA fixture copies are excluded from active ESLint scanning. Two unused simulation variable names and one mock return annotation were corrected without changing application behavior. The Edge test command now grants read access only to `supabase/functions`, which its entrypoint-adapter regression tests require. No network permission was granted to those tests.

## Checks

- Website: **796 tests in 103 files passed**; regular and strict type checks passed.
- Backend: **299 tests passed**; all Edge entrypoints type-check.
- ESLint: zero errors, one existing image optimization warning.
- Production build: passed with Next's webpack builder.
- npm audit: zero vulnerabilities. The first attempt could not reach the registry inside the sandbox; the network-enabled audit passed.
- Pending text source/evidence secret-pattern scan: zero findings. This is a scoped automated scan, not a guarantee about every possible confidential format.
- Website application source hash manifest and the backend comparison are saved alongside this report.

## Publication

Published source commit `354f22383926235a4a86c536c0feb2ed453a0a8f` produced READY production deployment `dpl_9K1PwUeDRTgSottZGRLWaw1GLfLT`, confirmed on the live alias. Public pages, booking page, sitemap and robots returned 200. Booking configuration is ready with a connected calendar. Three private Office routes redirect to login. The preserved unpublished About/comparison pages return 404 as expected.

GitHub's first fresh-checkout run exposed two build-check differences hidden by the existing local build: Next-generated declarations were missing before `tsc`, and Deno attempted to use the storefront's Node dependency directory. Type commands now run `next typegen` first, as required by the installed Next guide. Edge CI checks use Deno's independent dependency cache and do not write lockfiles. Both type commands were verified in an isolated fresh fixture with no `.next`, `next-env.d.ts` or environment files; individual worker checks also passed. The database regression job passed in GitHub. These are build/test configuration changes; Website application source and source fingerprint are unchanged.

GitHub accepted the direct main push using existing repository privileges before remote checks had finished. No protection settings were changed and no force push was used. Remote check results remain visible in the [Website Actions history](https://github.com/moveupwithmike/Teamtastic_Website/actions).

The original extra files are preserved byte-for-byte at local branch commit `09ad582c4b947a4a02ad3957b3697fd61acd97c9`. That branch has not been pushed or deployed. Canonical module/migration references now point to the corrected applied filenames; historical evidence and the rename map retain the prepared filenames.

Full operating configuration hash stayed `4617c509402c783d6e8874929f128cfb`. No email, payment, ad write, prospecting activation or schema/function deployment occurred.

Module readiness counts are unchanged: source synchronization does not turn a partially verified business workflow into a fully verified module. Stripe remains simulated; outbound, Reddit and ad writes remain off.
