# 01 — Marketing Site (Pages, Routing, SEO)

## Route inventory

| Route | Rendering | Purpose |
|---|---|---|
| `/` | Static | Home: Hero → value props → SoloDemo → GameQuiz → Pricing sections ([page.js](../../../src/app/page.js)) |
| `/games` | Static (client component) | Filterable 51-game catalog |
| `/games/[slug]` | SSG ×51 | Per-game detail (`generateStaticParams` from `gamesData.json`) |
| `/activities` | Static | **Alias**: re-exports the `/games` page component |
| `/pricing` | Static | Tier cards + interactive per-person estimator ([Pricing.js](../../../src/components/Pricing.js)) |
| `/team-experiences` | Static | Experience showcase, uses CTA banner + concierge modal |
| `/virtual-team-building` | Static | SEO landing page (priority 0.95 in sitemap) |
| `/virtual-family-game-night` | Static | **Light-theme** B2C page; opens concierge modal with `isFamily` |
| `/why-teamtastic` | Static | Positioning page |
| `/use-cases/[slug]` | SSG ×4 | hr-and-people-ops, remote-engineering-teams, virtual-intern-cohorts, private-vip-socials |
| `/blog` + 4 articles | Static | SEO content |
| `/resources` + faq, how-it-works, event-planning-guide | Static | Support content |
| `/api/leads` | Dynamic | Lead intake (doc 03) |
| `/api/stripe/webhook` | Dynamic (nodejs runtime) | Deposit recording (doc 04) |
| `/sitemap.xml`, `/robots.txt` | Generated | [sitemap.js](../../../src/app/sitemap.js), robots.js |

## Global layout

[layout.js](../../../src/app/layout.js) hard-codes `className="dark"` + `colorScheme: "dark"` on `<html>`; every page inherits zinc-950 background except `virtual-family-game-night`, which restyles itself locally. Shell: `PostHogProvider` (a no-op — see doc 05) → sonner `Toaster` → `Navbar` → page → `Footer`. Site-wide `metadata` (OG/Twitter cards) is defined once here with `metadataBase: https://teamtastic.events`.

## SEO surface — findings

1. **Sitemap contains two 404 URLs.** [sitemap.js](../../../src/app/sitemap.js) lists `/games/meme-battle` and `/games/sound-bite-trivia`; the real slugs are `what-the-meme` and (closest) `name-that-tune`. Neither `meme-battle` nor `sound-bite-trivia` exists in `gamesData.json`, so both sitemap entries 404.
2. **Sitemap omits most of the site.** Only 4 of 51 game pages are listed; `/games` (the index), `/activities`, `/team-experiences`, and `/virtual-family-game-night` are missing entirely. The sitemap is hand-maintained while the routes are data-driven — it should be generated from `gamesData.json` the same way `generateStaticParams` is.
3. **Game detail pages have no per-page metadata.** [games/[slug]/page.js](../../../src/app/games/[slug]/page.js) exports no `generateMetadata`, so all 51 pages share the root title/description. This forfeits the main SEO value of having 51 static pages.
4. **Catalog page sets `document.title` in a `useEffect`** ([games/page.js:56](../../../src/app/games/page.js)) — invisible to crawlers that don't execute JS and a flash-of-wrong-title for users. The page is a client component top-to-bottom; the conventional fix is a server `page.js` exporting `metadata` that renders a client `<CatalogView />`.
5. **`/activities` duplicate content.** [activities/page.js](../../../src/app/activities/page.js) re-exports the `/games` page component — two URLs serving identical content with no `canonical` tag, and importing one route's `page.js` from another is an anti-pattern (page modules are route entry points, not shared components). Either 301-redirect `/activities → /games` in `next.config.mjs` or extract the catalog into `src/components/` and give each route its own metadata + canonical.
6. **OG image is the 700 KB design mockup** (`/teamtastic_website_mockup.png`, declared 1920×1080). Fine functionally; worth replacing with a purpose-made compressed OG image.

## Coding-standards observations (site-wide)

- **ESLint currently fails with ~70 errors** (`react/no-unescaped-entities` across Hero, use-cases, blog; one `react-hooks/set-state-in-effect` in event-planning-guide). `next build` succeeds because builds don't run ESLint — so lint is effectively unenforced. Either fix the errors or codify the rules off; a failing-but-ignored linter is the worst of both.
- **~25 `no-img-element` warnings**: every image on the site uses `<img>` instead of `next/image`, giving up optimization/lazy-loading on an image-heavy marketing site.
- **No tests, no CI, no TypeScript.** There is no test script in `package.json` and nothing under `.github/`. For a lead-gen site the highest-value first test is an integration test around `/api/leads` (validation, idempotency, rate limit) — it's pure logic and easy to harness.
- `package.json` name is still `temp_next_app`.
- `jimp` sits in production `dependencies` but is only used by the root scraping scripts.

### November 22, 2026: dependency cleanup

The unused `jimp` production dependency was removed after confirming no active source imports it. Vitest and its coverage package are pinned to patched 4.1.12; advisory fixes stay within existing dependency ranges. The resulting audit reports zero vulnerabilities. Next remains on the previously deployed 16.4.6. The Website-only release preserves the hash-verified live source and changes only package files and the disconnected social-account creation fix. No host/game deployment is included.


### November 28, 2026: unpublished comparison correction

The preserved branch's `/vs/hooray-teams` page now uses dated, linked pricing evidence and labels unverified competitor features “Check with provider.” It no longer asserts absent public prices, a mandatory callback wait, absent previews or verified gameplay capacity. Every feature cell has readable text and table headers have explicit scope. This correction is tested locally and remains unpublished; see the Website Git reconciliation report.


The owner-approved scoped release excludes the separate About/FAQ/navigation work. Comparison links use the existing `/why-teamtastic` route, the unpublished named-host row is omitted, and only comparison discovery is added to the footer/sitemap. See the November 28 publication section of the Git reconciliation report for final live verification.


November 28 publication follow-up: the scoped fixes are live on deployment `dpl_A8scXp9BoTekAHb2EcADLQFWtkJW`. Public comparison and owner QA rejection/history proof passed; history-error branches retain automated proof and the warning rendering was checked separately. All QA rows were removed and operating controls stayed unchanged. The retired OAuth helper and other preserved edits were excluded. See the November 28 live evidence in the Git reconciliation report.


### November 28, 2026: unpublished About, FAQ and navigation draft

Local branch `draft/about-faq-navigation-20261128` adds `/about`, its sitemap entry and header/footer links, while keeping the already published comparison link. Founder hosting is a request subject to availability; the free Arcade remains self-hosted. The quote CTA opens the inquiry quiz. A clearly labelled testimonial excerpt preserves existing wording/attribution. About has page-specific canonical/Open Graph/Twitter metadata; the unverified company LinkedIn `sameAs` edit remains excluded.

The homepage renders six native FAQ disclosures and the same answers in FAQPage data. Hosted FAQ/Offer prices use `src/lib/pricing.js`; capacity is confirmed with the quote instead of guaranteeing a particular crowd size. The FAQ has a named section/anchor and decorative plus signs are hidden from assistive technology. The test transform now covers root `src/app/page.js` as well as nested pages.

Navigation uses the expanded desktop layout from the XL breakpoint, tighter nonwrapping link spacing, a compact mobile brand/CTA, accurate drawer state/target, Escape-to-close/focus return and a scrollable short-screen drawer. Existing booking-page, focused landing-page and family conversation behavior is preserved. Local browser checks found no horizontal overflow or header collisions in seven About and six family viewport cases; disclosure, keyboard, image and link tests passed. No live release occurred. See the Git reconciliation report and local evidence for the exact limits.

### November 28, 2026: approved About/FAQ/navigation release verified

The selected draft above is now published through PR #9 (`bc684de0495a63bc14cf018368d502402af8b05f`) and READY production `dpl_Arugi7Je9AXhmaK9bj7bGMpAC6qS`. Live public browser/HTTP checks verify About, portrait, own metadata, quote/footer/menu links, keyboard interaction, six FAQ/schema answers, responsive layout and sitemap. The company LinkedIn Organization.sameAs edit remains excluded. No backend, payment, game/Host or operating-control change. See the Git reconciliation report for proof and remaining scope limits.
