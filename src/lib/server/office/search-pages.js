import sitemap from "@/app/sitemap";
import { EVENTS_ORIGIN } from "@/lib/events-seo";

// Only the application's public routes can be fetched. Never crawl arbitrary
// URLs from search terms, links, forms, redirects or remote sitemap entries.
export const searchKnownPaths = [...new Set(sitemap().map(({ url }) => new URL(url))
  .filter(url => url.origin === EVENTS_ORIGIN && /^\/[a-z0-9/-]*$/.test(url.pathname))
  .map(url => url.pathname))];

export const priorityPages = ["/game-show", "/virtual-team-building", "/pricing", "/blog/virtual-icebreaker-games", "/team-experiences", "/"];
