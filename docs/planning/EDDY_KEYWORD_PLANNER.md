# Eddy SEO and private keyword research

The owner can refresh search data in Office → SEO & Organic Growth. The authenticated search cron runs every day at 12:00 UTC. It checks public pages and queries Search Console, then prepares one private article each UTC week when enabled. An approved brief gets priority. The owner can edit, approve or reject the finished copy. Approval never publishes.

## Keyword Planner boundary

- The website signs a bodyless POST to `seo-keyword-ideas` using the production-only Ed25519 private key. Only the server has that key. The public Supabase key identifies the project. The function authenticates the signature itself, so legacy gateway JWT verification is off. A public key alone cannot request ideas.
- Only signatures within 45 seconds of the server clock are accepted. No query, arbitrary path, account override or payload is accepted. The fixed US English seeds contain no CRM or search history data.
- The function uses the existing Google Ads reporting OAuth credentials inside Supabase. The only Google calls are the token refresh and [generateKeywordIdeas](https://developers.google.com/google-ads/api/docs/keyword-planning/generate-keyword-ideas), which returns estimated monthly searches. Redirects are disabled. The function has no campaign, budget, billing, generic query or mutation operation. This restriction applies to the integration. The existing Google account permissions are unchanged.
- The server-only database function reserves at most **three attempts per UTC day**, shared across cron and manual refreshes. It enforces two minutes between attempts and caches the first successful result for the rest of that day. An upstream error consumes an attempt. A database failure prevents a new request. The table has RLS and no public policies. The service role alone has access.
- The dashboard ranks up to 12 relevant ideas. Unknown estimates remain unknown. If access fails, the dashboard labels the separate product suggestions and keeps Search Console reporting available. Logs should never contain request headers, key material or raw provider errors.

## Operations

Check the migration ledger first. Keep the original draft and keyword quota migrations unchanged. Before releasing this revision of the website, apply the forward migration `20261230153509_eddy_search_writer_guards.sql` separately through the reviewed database release process. It narrows draft grants and adds the required write counter. The site refuses to call the writer if the database cannot return a verified reservation. Deploy the Supabase function and configure its verification key before enabling the website feature. The existing Supabase runtime supplies named secret keys for the private quota operations. Google credentials stay in Supabase for this integration. Do not copy the Ads refresh token into the website.

Set `EDDY_KEYWORD_VERIFY_KEY` in Supabase to the base64 SPKI public key and store the matching base64 PKCS8 `EDDY_KEYWORD_SIGNING_KEY` as a sensitive production-only Vercel variable. Rotate these as a pair. Set `EDDY_KEYWORD_PLANNER_ENABLED=true` in production to enable the connector. Turn the flag off and redeploy to stop website requests. Removing the verification key disables function access immediately after the setting propagates.

The website uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Set `EDDY_SEO_OWNER_EMAIL` to the designated Office owner and `EDDY_SEO_WEEKLY_DRAFTS=true` to enable private weekly drafting. Existing Office authentication, master switch and reporting controls still apply.

## Writer limits and permissions

The owner must also have Office access. Omitting `EDDY_SEO_OWNER_EMAIL` disables editorial actions and scheduled writing. The writer requires both the master switch and marketing reporting. It accepts up to three writing reservations per UTC day across manual and weekly work. Each scheduled slot has at most three attempts in total. A failed or interrupted run consumes an attempt. These are request limits, not a dollar budget. Each request allows up to 5,500 generated tokens. Pre-migration drafts start with one recorded attempt because historic retries cannot be reconstructed.

The database serializes writing claims and brief decisions. After writing starts, review the copy instead of modifying its source brief. Approved and rejected revisions are locked. Neither the cron nor the review action writes public content.

These invoker triggers operate only on the search tables and read the existing reporting switches. They require no database extension, network grants, new role, default-privilege changes or elevated function execution. Keep the separate pg_net permissions and handoff work independent.

## Google project approval

A signed request can still receive `DEVELOPER_TOKEN_NOT_APPROVED` while the project has Explorer access. Check [Google's access requirements](https://developers.google.com/google-ads/api/docs/api-policy/access-levels). In the Google Cloud project used by the reporting client, check Branding and Verification Center, then request Basic access in the Google Ads API overview. Confirm keyword research is an approved use. Keep the existing reporting credentials in place. Once approved, the next scheduled sync or an owner refresh can check for results.

If Google asks for a use description, the following accurately describes this connector.

> Our internal Teamtastic Events dashboard requests keyword ideas and historical US English search estimates for virtual events. Staff use this information to review editorial topics. The server sends fixed product phrases, caches a daily report, and allows at most three attempts per UTC day. This connector has no campaign management, budget, or billing capabilities. Content requires owner review before publication.

## Regression checks

Run the following from the repository root.

```sh
deno test --config=supabase/tests/deno.json --frozen supabase/tests/seo-keyword-ideas-test.ts
npx vitest run src/lib/server/office/search-growth.test.js
```

Run `supabase/tests/eddy_keyword_limit.sql` only in a clean, isolated database with the migration applied and reporting enabled. Run `supabase/tests/eddy_search_writer_guards.sql` in that same isolated environment. Both tests roll back their reservations. Check that the live dashboard shows a recent import. Use the private daily attempt count to verify cache reuse without logging provider data.
