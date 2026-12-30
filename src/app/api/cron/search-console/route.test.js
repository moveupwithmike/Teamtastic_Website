// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
const sync = vi.fn();
const weekly = vi.fn();
const record = vi.fn();
vi.mock("@/lib/server/office/search-drafts", () => ({weeklySearchDraft:(...args)=>weekly(...args)}));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => ({from:()=>({insert:record})}) }));
vi.mock("@/lib/server/office/search-console", () => ({ syncSearchConsole: (...args) => sync(...args) }));
const originalSecret = process.env.CRON_SECRET;
afterEach(() => {
  if (originalSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalSecret;
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Search Console daily import authorization", () => {
  it("requires a configured secret and rejects unauthenticated requests before syncing", async () => {
    const { GET } = await import("./route");
    delete process.env.CRON_SECRET;
    expect((await GET(new Request("https://www.teamtastic.events/api/cron/search-console"))).status).toBe(503);
    process.env.CRON_SECRET = "cron-secret";
    expect((await GET(new Request("https://www.teamtastic.events/api/cron/search-console", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    vi.stubEnv("EDDY_SEO_WEEKLY_DRAFTS","true");
    const wrong=new Request("https://www.teamtastic.events/api/cron/search-console?secret=cron-secret", {
      headers:{authorization:"Bearer cron-secrex","x-vercel-cron":"1"},
    });
    expect((await GET(wrong)).status).toBe(401);
    expect(sync).not.toHaveBeenCalled();
    expect(weekly).not.toHaveBeenCalled();
  });

  it("only schedules after a successful enabled sync and keeps failure logs free of credentials",async()=>{
    const {GET}=await import("./route");
    process.env.CRON_SECRET="cron-secret";
    const call=()=>GET(new Request("https://www.teamtastic.events/api/cron/search-console",{
      headers:{authorization:"Bearer cron-secret","x-vercel-oidc-token":"private-value"},
    }));
    vi.stubEnv("EDDY_SEO_WEEKLY_DRAFTS","false");
    sync.mockResolvedValue({ok:true});
    await call();
    vi.stubEnv("EDDY_SEO_WEEKLY_DRAFTS","true");
    sync.mockResolvedValueOnce({ok:true,skipped:true}).mockResolvedValueOnce({ok:false});
    await call();
    await call();
    expect(weekly).not.toHaveBeenCalled();
    weekly.mockResolvedValueOnce("already_scheduled").mockResolvedValueOnce("daily_limit").mockRejectedValueOnce(new Error("private-value"));
    expect((await call()).status).toBe(200);
    expect(record).not.toHaveBeenCalled();
    expect((await call()).status).toBe(503);
    const result=await call();
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("private-value");
    expect(JSON.stringify(record.mock.calls)).not.toContain("private-value");
    expect(record).toHaveBeenCalledTimes(2);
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
