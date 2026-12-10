# Beta dependency repair — December 10, 2026

**Published with owner approval in PR #28; production and live read-only checks verified.** The final candidate passes 963 tests in 121 files, normal/strict types, lint (one existing warning), the default production build and a full npm audit with zero vulnerabilities. This is a dependency repair, not whole-system beta approval.

DOMPurify 3.4.18 was pulled by PostHog. The harmless nested-form regression reproduces the reported template-marker bypass before the update and cannot reproduce it with patched 3.5.0. Ordinary formatting, script/event stripping and unsafe-link stripping still pass. No JavaScript payload executes. The Website itself does not directly enable the affected template option; exploitation of this Website was not established.

The full audit also found development-only cross-spawn and minimatch advisories. Compatible fixes 7.1.1 and 11.0.10 retain their existing dependency ranges. PostHog, Next and all direct dependencies stay unchanged. The only lock changes are version, resolved URL and integrity for these three packages; no overrides or direct dependencies added.

Two proposal tests had a December 1 future-expiry fixture which is now past. Freeze only Date during that file and restore it after each test. Production expiry validation remains unchanged; all denial tests pass. Initial registry connection resets and Google font download timeouts are recorded; final checks succeeded without disabling integrity, mocking fonts or suppressing build errors.

## Reproduce

From the repository root after installing this candidate's lockfile:

```sh
node docs/tracking/evidence/2026-12-10-beta-dependency-fix/sanitizer-regression.mjs
npm audit --audit-level=high
npm run lint
npm run typecheck
npm run typecheck:strict
npm test -- --maxWorkers=2
npm run build
```

The tested local build used no private env: public Supabase URL/key were synthetic build-only placeholders. No business provider was contacted. The archived SDK product-tour bundles contain their own older sanitizer; the inspected consumer does not enable the template option. This patch closes the installed-package audit findings and does not rewrite external SDK bundles or claim blanket security clearance.

The approved patch is merged into main and published to the Website. No database/settings, provider activation, sending, prospecting, paid plan, Stripe payment, Reddit/ad writes, gameplay or Host work occurred. No operating controls or credentials were changed. Other beta findings—public offer/claims, incident housekeeping, Google Ads access and the controlled Apollo journey—remain separate.

## Sources

- [DOMPurify advisory](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j) and [patched 3.5.0 release](https://github.com/cure53/DOMPurify/releases/tag/3.5.0).
- [cross-spawn advisory](https://github.com/advisories/GHSA-w3gc-668g-rf8f).
- [minimatch advisory](https://github.com/advisories/GHSA-3924-r96c-gp9w).

See verification.json, before/after proof, full audit, package checksums and test-summary.txt.

## Published release

PR #28 merged as `e7a9307`; Vercel `dpl_SDS8MSzhWTkiGWoqL6GSaqV1ePny` is Ready and serves the public domain. All required CI checks pass. Five GET-only checks pass: homepage, booking, Office login, signed-out Office redirect and payment return. No payment or sending was performed. See release-verification.json for provenance and limits.
