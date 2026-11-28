// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
const sync = vi.fn();
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => ({}) }));
vi.mock("@/lib/server/office/search-console", () => ({ syncSearchConsole: (...args) => sync(...args) }));
const originalSecret = process.env.CRON_SECRET;
afterEach(() => {
  if (originalSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalSecret;
  vi.clearAllMocks();
});

describe("Search Console daily import authorization", () => {
  it("requires a configured secret and rejects unauthenticated requests before syncing", async () => {
    const { GET } = await import("./route");
    delete process.env.CRON_SECRET;
    expect((await GET(new Request("https://www.teamtastic.events/api/cron/search-console"))).status).toBe(503);
    process.env.CRON_SECRET = "cron-secret";
    expect((await GET(new Request("https://www.teamtastic.events/api/cron/search-console", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    expect(sync).not.toHaveBeenCalled();
  });

  it("runs the import with a valid secret and reports a provider failure", async () => {
    const { GET } = await import("./route");
    process.env.CRON_SECRET = " cron-secret\n";
    sync.mockResolvedValueOnce({ ok: true, pages: 7 }).mockResolvedValueOnce({ ok: false, reason: "search_property_access_missing" });
    const request = () => new Request("https://www.teamtastic.events/api/cron/search-console", { headers: { authorization: "Bearer cron-secret" } });
    expect((await GET(request())).status).toBe(200);
    expect((await GET(request())).status).toBe(503);
  });
});
