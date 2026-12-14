// @vitest-environment node
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { THEMES } from "@/lib/themes";
import { POSTS } from "@/lib/blog-posts";
import gamesPool from "@/lib/gamesData.json";
import { FAMILY_DEMAND_ROUTES } from "@/lib/family-demand";

describe("sitemap", () => {
  it("includes the themes hub and every live theme route", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain("https://www.teamtastic.events/themes");
    for (const theme of THEMES) {
      expect(urls).toContain(`https://www.teamtastic.events/themes/${theme.slug}`);
    }
  });

  it("uses each theme's real content date rather than a shared fabricated date for theme pages", () => {
    for (const theme of THEMES) {
      const entry = sitemap().find((e) => e.url === `https://www.teamtastic.events/themes/${theme.slug}`);
      expect(entry).toBeTruthy();
      expect(entry.lastModified).toBe(theme.seo.lastModified);
      expect(entry.changeFrequency).toBe(theme.seo.changeFrequency);
      expect(entry.priority).toBe(theme.seo.priority);
    }
  });

  it("uses the public www host and excludes routes that redirect", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.every((url) => new URL(url).origin === "https://www.teamtastic.events")).toBe(true);
    expect(urls).toContain("https://www.teamtastic.events/");
    expect(urls).not.toContain("https://www.teamtastic.events/activities");
    expect(urls).not.toContain("https://www.teamtastic.events/games/zoom-in");
    expect(urls).toContain("https://www.teamtastic.events/games/zoom-in-image");
  });

  it("emits no duplicate routes", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("includes the family-demand landing pages and trivia starter", () => {
    const urls = sitemap().map((entry) => entry.url);
    for (const route of [...FAMILY_DEMAND_ROUTES, "/family-trivia-starter"]) {
      expect(urls).toContain(`https://www.teamtastic.events${route}`);
    }
  });

  it("includes the legal policy pages with honest last-modified dates", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain("https://www.teamtastic.events/privacy");
    expect(urls).toContain("https://www.teamtastic.events/terms");
    expect(urls).toContain("https://www.teamtastic.events/cancellation-policy");
    for (const [route, lastModified] of [["/privacy", "2026-08-29"], ["/terms", "2026-12-12"], ["/cancellation-policy", "2026-08-29"]]) {
      const entry = sitemap().find((e) => e.url === `https://www.teamtastic.events${route}`);
      expect(entry?.lastModified).toBe(lastModified);
    }
  });

  it("derives blog lastModified from each post's own tracked date, not a fabricated shared date", () => {
    const entries = sitemap();
    for (const post of POSTS) {
      const entry = entries.find((e) => e.url === `https://www.teamtastic.events/blog/${post.slug}`);
      expect(entry).toBeTruthy();
      const expected = new Date(post.date).toISOString().split("T")[0];
      expect(entry.lastModified).toBe(expected);
    }
    // Two posts published on different real dates must not collapse to one shared value.
    const dates = new Set(entries.filter((e) => e.url.includes("/blog/")).map((e) => e.lastModified));
    expect(dates.size).toBeGreaterThan(1);
  });

  it("omits lastModified for pages with no genuinely tracked update date, instead of fabricating today's date", () => {
    const entries = sitemap();
    const homepage = entries.find((e) => e.url === "https://www.teamtastic.events/");
    expect(homepage.lastModified).toBeUndefined();

    const firstGame = gamesPool[0];
    const gameEntry = entries.find((e) => e.url === `https://www.teamtastic.events/games/${firstGame.slug}`);
    expect(gameEntry).toBeTruthy();
    expect(gameEntry.lastModified).toBeUndefined();
  });

  it("never emits today's date as a fabricated lastModified for undated routes", () => {
    const today = new Date().toISOString().split("T")[0];
    const undatedUrls = ["https://www.teamtastic.events/", "https://www.teamtastic.events/pricing", "https://www.teamtastic.events/games"];
    for (const entry of sitemap()) {
      if (undatedUrls.includes(entry.url)) {
        expect(entry.lastModified).not.toBe(today);
      }
    }
  });
});
