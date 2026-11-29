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


## November 28: two unpublished findings repaired on preserved branch

**Status: fixed and tested locally; not published.** Branch `preserved/website-unpublished-20261127` was opened in a separate worktree and merged with current main's build-check configuration. Main and production remain unchanged.

1. **Comparison accuracy/accessibility:** removed unsupported claims about no public competitor pricing, mandatory callbacks, no free previews, repeat-host guarantees and tested large-group capacity. The page credits both providers' published prices and online quote paths. Hooray Teams values are tied to [its pricing page](https://www.hoorayteams.com/pricing/) as checked November 28, 2026: group pricing starts at $249 for 1–20 people; per-person options start at $25; the provider describes an instant quote and personalization process. Unknown free-tier and named-host details say “Check with provider,” not “No.” Comparison cells contain visible text and decorative icons are hidden from screen readers; table headers identify rows and columns. Teamtastic's hosted CTA remains a quote request, with no claim that submitting it reserves a date.
2. **Review/history outcomes:** the shared audit helper now returns a recording receipt without changing existing callers' failure behavior. The campaign action catches separate audit transport errors and checks database rejection receipts after its review RPC settles. Both saved approvals and rejections retain a successful result and show a separate history warning. The page explicitly says the review remains saved, no email was sent, and it should not be repeated just to repair history. A failed review never claims success. Failed review history uses a stable error label even if the RPC returned no explicit error. No automatic history repair or duplicate review is performed.

**Verification:** 17 new regression failures reproduced against the original implementations; all 22 targeted checks now pass. Full Website suite: 816 tests / 106 files passed. Website, strict and Edge types pass; 307 Edge fixture tests pass (including eight unchanged historical setup-helper tests). Lint has no errors and one existing image warning. Local production build and zero-vulnerability npm audit passed after retrying required font/advisory downloads with network access. No live database write, owner-browser action, email, provider mutation, payment, gameplay or Host operation occurred. Fixtures have no live credentials.

The expired reporting authorization helper remains historical preserved work and must be excluded from any future publication. These two repairs do not approve the other original About/FAQ/navigation edits or replace a later live verification. Live module readiness ratings are unchanged.

[Repair evidence](evidence/2026-11-28-unpublished-website-repairs/verification.json) · [Comparison sources](evidence/2026-11-28-unpublished-website-repairs/comparison-sources.json).


## November 28: approved publication of comparison and history repairs

The owner approved publication of both tested fixes, excluding the retired reporting authorization helper. The release is assembled from current main with an explicit source allowlist. It includes the corrected comparison page, its footer/sitemap discovery links, campaign review/history receipt handling and regression tests. It excludes the separate About biography, homepage FAQs, LinkedIn metadata, About navigation, campaign evidence-default edit, temporary OAuth helper and its historical test.

The comparison uses the existing `/why-teamtastic` page instead of the unpublished `/about` page, and drops the named-host comparison row that depended on that unpublished biography. An added regression checks that dependency boundary. Unknown competitor details remain explicitly unverified. This scoped release passed 817 Website tests / 106 files, 299 active Edge tests, lint and types, a local production build and a zero-vulnerability dependency audit. Font/advisory downloads required a network-enabled retry. Original 22-case preserved-branch evidence is retained above; the selected release adds the existing-page dependency check.

Publication and live verification completed: pull request #7 passed all required checks and produced READY deployment `dpl_A8scXp9BoTekAHb2EcADLQFWtkJW` from commit `d250bc689ac0952992140727e21bef69bf413a32`. Chrome and HTTP verified the public comparison, source links, readable cells and sitemap discovery. A signed-in owner rejected the suppressed QA draft: the database confirmed `rejected`, exactly one completed history entry, and zero messages. The warning was verified separately through a display-only result URL; no production audit failure or outage was induced. All three disposable QA records and their one audit record were removed; no QA rows remain. The retired helper returns 404. Full operating configuration hash is unchanged. Status rows M01/M06 are updated with these explicit limits. [Live evidence](evidence/2026-11-28-comparison-history-publication/verification.json). Operating configuration was read before release and remains off for outbound/prospecting, nurture, social writes, Reddit approval and advertising writes. Stripe remains simulated; no gameplay or Host change is included.


## November 28: remaining About, FAQ and navigation draft

**Prepared locally; not published.** Branch `draft/about-faq-navigation-20261128` starts from current main and selects only five remaining public-page files, plus tests/test configuration. It excludes the expired authorization helper, campaign edits and unverified company-profile metadata.

- About now requests Michael subject to availability, labels the inquiry action as a quote request and distinguishes the self-hosted tier. Its testimonial is an unchanged, attributed excerpt; the preserved teaching/DJ story remains for the owner's wording review. Canonical and social share metadata belong to About itself.
- Six visible native FAQs mirror their JSON-LD answers. Price copy and the Service offer use the central pricing helper; group capacity and package availability are confirmed through the quote.
- About links work in both footer variants and the menu; the existing comparison link and sitemap entry remain. The responsive header avoids collisions at tested phone/tablet/desktop widths. Menu state is announced, Escape closes it and returns focus, and short screens can scroll the drawer. Existing booking and family actions retain regression coverage.

**Proof:** the original preserved draft fails 11 of the 16 new focused cases; the repaired draft passes all 16. Full suite: 833 tests / 110 files passed. All 299 unchanged active Edge tests, type checking, lint (one existing image warning), the final production build and zero-vulnerability dependency audit pass. Network was required only for existing fonts/advisory downloads. Browser proof covers seven About and six family viewport cases, portrait loading, header geometry, keyboard FAQ opening, schema equality, menu closing/focus and quote/footer navigation. No live credentials or records were used and no form was submitted.

Local preview: `http://127.0.0.1:3276/about` (the localhost-only server remains available for review). Screenshot is in ignored local output, not published. Main/live readiness ratings are unchanged. No push, PR, main merge, deployment, database/control change, Stripe transaction, outbound activity, Reddit/ad write, gameplay or Host action occurred.

[Draft verification and limits](evidence/2026-11-28-about-faq-navigation/verification.json) · [Browser proof](evidence/2026-11-28-about-faq-navigation/browser-proof.json).

## November 28: approved About, FAQ and navigation published

Owner-approved source `bd4cd28d81b55dbcaa14d90cae903e0687894cfb` passed all three required checks and merged via PR #9 as `bc684de0495a63bc14cf018368d502402af8b05f`. Production `dpl_Arugi7Je9AXhmaK9bj7bGMpAC6qS` is READY and serves the live alias. This supersedes the unpublished status of the selected About/FAQ/navigation draft above.

Live browser checks passed portrait/metadata, About footer/menu selection, quote-to-inquiry navigation without submission, Escape/focus, six matching FAQ/schema answers, keyboard price disclosure and no horizontal overflow at 320, 640, 768 and 1280px. HTTP checks passed About/home/book/comparison/portrait/sitemap; About appears once using the existing apex canonical URL. Private Office redirects to login and retired helper remains 404. A first smoke assertion assumed a www sitemap URL; it was corrected to the existing apex convention. Initial browser selectors did not match the native summary; the exact summary keyboard check then passed. Collapsed answers were compared using textContent, not hidden innerText. No application change was needed for these test-harness corrections.

M01 status and the module map are updated; overall readiness totals stay unchanged. Full operating configuration hash before/after is identical (`4617c509402c783d6e8874929f128cfb`). No database writes, messages or payment/provider calls. Stripe simulated; outbound, Reddit and ad writes off; gameplay/Host untouched. The retired helper, campaign extras and unverified company LinkedIn metadata remain excluded. [Live evidence](evidence/2026-11-28-about-faq-navigation/verification.json).
