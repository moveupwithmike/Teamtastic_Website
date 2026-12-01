# GDELT access review — November 30, 2026

GDELT remains unavailable for Eddy's tested requests. One hosted, authenticated Website diagnostic returned provider HTTP 429 after the earlier local tests. The diagnostic itself returned 200, recorded no signals or prospects, and sent no messages. Its next reservation was denied by the persisted cooldown. This rules out a problem isolated to the local computer; it does not establish the provider's exact cause.

GDELT collection remains disabled. Existing request pacing and outage handling are retained. Only the diagnostic audit and request-pacing timestamp advanced; source selection, disabled state and payment configuration were retained.

## Alternatives reviewed before any provider change

Prices checked November 30, 2026, monthly billing; no subscriptions or trials started. These are documented candidates, not verified replacement integrations.

| Candidate | Listed price | Fit and remaining work |
| --- | --- | --- |
| [GNews Essential](https://gnews.io/) | €49.99/month | Best initial commercial candidate to evaluate: 1,000 requests/day, 25 articles/request. Paid commercial use is explicit; free access is for evaluation/noncommercial use. Company coverage and reliability still need a bounded pilot. |
| [TheNewsAPI Basic](https://www.thenewsapi.com/pricing) | $19/month | Lower-priced candidate: 2,500 requests/day, 25 articles/request. Obtain explicit confirmation that this automated commercial API use is approved under its published terms before choosing. |
| [NewsAPI.org Business](https://newsapi.org/pricing) | $449/month | Supported production offering, but a large cost for Eddy's current small batches. Free Developer access excludes hosted staging/production, including internal use. |
| [GDELT downloadable NGrams](https://blog.gdeltproject.org/ukraine-api-rate-limiting-web-ngrams-3-0/) | Storage/compute cost not estimated | Official GDELT alternative for rate-limited API users. Requires a separate download/index pipeline and validation; substantial work relative to a small API adapter. |

Recommendation: evaluate GNews before any switch. Do not subscribe or configure it on this report alone. Keep GDELT and all acquisition activation off while the owner reviews the choice. No new provider has been tested, connected or installed.

## Proposed implementation scope if approved later

1. Store the chosen key securely on the server; keep the source disabled.
2. Add an explicit provider adapter rather than replacing the GDELT URL. GNews limits its query to 200 characters; the existing long company/event query needs a bounded rewrite.
3. Normalize article titles, URLs, publication time, source and language into Eddy's existing evidence shape. Preserve company matching, deduplication and honest company-activity scoring.
4. Test real bounded retrieval, no-result responses, quota/429/outage recovery, saved-news replay and downstream QA scoring/queue behavior without sending.
5. Report results and seek owner sign-off before provider activation or recurring spend.

## Official source references

- [GNews search contract](https://docs.gnews.io/endpoints/search-endpoint) and [commercial-use terms](https://gnews.io/legal/terms-of-service).
- [TheNewsAPI search contract](https://www.thenewsapi.com/documentation) and [terms requiring clarification](https://www.thenewsapi.com/tos).
- [NewsAPI.org Everything endpoint](https://newsapi.org/docs/endpoints/everything).
- [GDELT NGrams architecture](https://blog.gdeltproject.org/announcing-the-new-web-news-ngrams-3-0-dataset/).

The Directory query was `news API` with no filters. Its saved CLI credential was expired, so no Directory results were used, no login was refreshed and no account/payment operation followed. Official provider documentation supplied the comparison. Provider availability and article coverage have not been independently benchmarked.

See `verification.json` and `live-evidence.json` for the hosted result, held follow-up and unchanged controls hash. No gameplay, game server or Host work occurred.
