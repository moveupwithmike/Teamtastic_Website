// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { fetchSearchConsole, searchSuggestions, searchWindow, searchPagePath, searchSnapshotIsStale } from "./search-console";

vi.mock("server-only", () => ({}));

const env = {
  NODE_ENV: /** @type {const} */ ("test"),
  GOOGLE_MARKETING_CLIENT_ID: " id\n", GOOGLE_MARKETING_CLIENT_SECRET: " secret\n",
  GOOGLE_MARKETING_REFRESH_TOKEN: " token\n", GOOGLE_SEARCH_CONSOLE_SITE_URL: "sc-domain:teamtastic.events\n",
};
const reply = (body, status = 200) => ({ ok: status === 200, status, json: async () => body });

it("does not treat missing, invalid or future Search Console timestamps as fresh", () => {
  const now = Date.parse("2026-11-22T20:00:00Z");
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    for (const value of [null, "", "invalid-date", "2026-11-23T20:00:00Z", "2026-11-20T19:59:59Z"]) expect(searchSnapshotIsStale(value)).toBe(true);
    expect(searchSnapshotIsStale("2026-11-22T12:00:00Z")).toBe(false);
    expect(searchSnapshotIsStale("2026-11-20T20:00:00Z")).toBe(false);
  } finally { clock.mockRestore(); }
});

describe("Search Console imports", () => {
  it("trims existing credentials, verifies property access, and fetches page totals separately from query rows", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(reply({ access_token: "access" }))
      .mockResolvedValueOnce(reply({ siteEntry: [{ siteUrl: "sc-domain:teamtastic.events", permissionLevel: "siteOwner" }] }))
      .mockResolvedValueOnce(reply({ rows: [{ keys: ["virtual icebreaker games", "https://www.teamtastic.events/blog/virtual-icebreaker-games"], clicks: 1, impressions: 30, ctr: 1/30, position: 12 }] }))
      .mockResolvedValueOnce(reply({ rows: [{ keys: ["https://teamtastic.events/blog/virtual-icebreaker-games/"], clicks: 3, impressions: 40, ctr: 0.075, position: 10 }, { keys: ["https://www.teamtastic.events/blog/virtual-icebreaker-games"], clicks: 1, impressions: 10, ctr: 0.1, position: 20 }] }));
    const metrics = await fetchSearchConsole({ env, fetchImpl, now: new Date("2026-11-21T15:00:00Z") });
    const body = fetchImpl.mock.calls[0][1].body;
    expect(body.get("client_id")).toBe("id");
    expect(body.get("client_secret")).toBe("secret");
    expect(body.get("refresh_token")).toBe("token");
    expect(metrics.pages[0]).toMatchObject({ page: "/blog/virtual-icebreaker-games", clicks: 4, impressions: 50, position: 12, ctr: 0.08 });
    expect(metrics.top_queries[0].clicks).toBe(1);
    expect(JSON.parse(fetchImpl.mock.calls[2][1].body)).toMatchObject({ dimensions: ["query", "page"], dataState: "final" });
    expect(metrics).toMatchObject({ startDate: "2026-10-22", endDate: "2026-11-18", truncated: false });
  });

  it("rejects unverified property access and reports invalid OAuth without leaking provider responses", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(reply({ access_token: "access" }))
      .mockResolvedValueOnce(reply({ siteEntry: [{ siteUrl: "sc-domain:teamtastic.events", permissionLevel: "siteUnverifiedUser" }] }));
    await expect(fetchSearchConsole({ env, fetchImpl })).rejects.toThrow("search_property_access_missing");
    await expect(fetchSearchConsole({ env, fetchImpl: vi.fn().mockResolvedValue(reply({ error: "invalid_client", error_description: "private data" }, 401)) }))
      .rejects.toThrow("google_marketing_token_invalid_client");
  });

  it("uses a finalized 28-day Pacific date range at a UTC date boundary", () => {
    expect(searchWindow(new Date("2026-11-21T02:00:00Z"))).toEqual({ startDate: "2026-10-21", endDate: "2026-11-17" });
    expect(searchPagePath("https://evil.example/blog/games")).toBeNull();
    expect(searchPagePath("//evil.example/blog/games")).toBeNull();
    expect(searchPagePath("/blog/games?utm_source=x")).toBe("/blog/games");
  });

  it("grounds suggestions in observed demand, reuses matching articles, and deduplicates page updates", () => {
    const metrics = { property: "sc-domain:teamtastic.events", startDate: "2026-10-22", endDate: "2026-11-18",
      top_queries: [
        { query: "virtual icebreaker games", page: "/", impressions: 50, clicks: 1, ctr: 0.02, position: 20 },
        { query: "virtual icebreaker games for teams", page: "/", impressions: 30, clicks: 1, ctr: 1/30, position: 18 },
        { query: "remote holiday games for engineers", page: "/", impressions: 25, clicks: 0, ctr: 0, position: 40 },
        { query: "virtual trivia", page: "/", impressions: 2, clicks: 0, ctr: 0, position: 50 },
      ] };
    const suggestions = searchSuggestions(metrics, ["/blog/virtual-icebreaker-games"]);
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]).toMatchObject({ kind: "update", target_path: "/blog/virtual-icebreaker-games", evidence: { impressions: 50, source: "google_search_console" } });
    expect(suggestions[1]).toMatchObject({ kind: "article", target_path: "/blog/remote-holiday-games-for-engineers" });
    expect(searchSuggestions({ top_queries: [] })).toEqual([]);
  });
});
