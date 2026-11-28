// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const originalEnv = { ...process.env };

function ok(body = {}) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
}

describe("protected advertising provider controls", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = {
      ...originalEnv,
      GOOGLE_MARKETING_CLIENT_ID: "client",
      GOOGLE_MARKETING_CLIENT_SECRET: "secret",
      GOOGLE_MARKETING_REFRESH_TOKEN: "refresh",
      GOOGLE_ADS_CUSTOMER_ID: "123-456-7890",
      META_AD_ACCOUNT_ID: "111",
      META_MARKETING_ACCESS_TOKEN: "meta-token",
      META_GRAPH_API_VERSION: "v25.0",
    };
  });

  afterEach(() => { process.env = { ...originalEnv }; });

  it("blocks incomplete Meta setup before requests", async () => {
    const fetchImpl=vi.fn(); const {changeAdvertisingCampaignStatus}=await import("./advertising-controls");
    await expect(changeAdvertisingCampaignStatus({platform:"meta_ads",external_campaign_id:"444"},"active",fetchImpl)).rejects.toMatchObject({code:"meta_mapping_invalid"});
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("pauses Google without changing its budget", async () => {
    const fetchImpl = vi.fn((url, _options = {}) => url.includes("oauth2.googleapis.com") ? ok({ access_token: "access", scope: "https://www.googleapis.com/auth/adwords" }) : ok({ results: [{resourceName:"customers/1234567890/campaigns/222"}] }));
    const { changeAdvertisingCampaignStatus } = await import("./advertising-controls");
    await changeAdvertisingCampaignStatus({ platform: "google_ads", external_campaign_id: "222", external_budget_id: "333", daily_budget_cents: 1000 }, "paused", fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][0]).toContain("campaigns:mutate");
    expect(fetchImpl.mock.calls[1][1].headers).not.toHaveProperty("developer-token");
  });

  it.each([undefined, "https://www.googleapis.com/auth/analytics.readonly"])("blocks Google campaign requests without verified Ads scope: %s", async (scope) => {
    const fetchImpl = vi.fn((_url) => ok({ access_token: "access", scope }));
    const { changeAdvertisingCampaignStatus } = await import("./advertising-controls");
    await expect(changeAdvertisingCampaignStatus({ platform: "google_ads", external_campaign_id: "222" }, "paused", fetchImpl)).rejects.toMatchObject({code:"google_ads_authorization_scope_missing"});
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toContain("oauth2.googleapis.com");
  });

  it.each(["campaign", "customer", "manager", "budget"])("rejects malformed Google %s IDs before any request", async (kind) => {
    const control = { platform: "google_ads", external_campaign_id: "222", external_budget_id: "333", daily_budget_cents: 1000,hard_daily_cap_cents:1500,currency:"USD",time_zone:"America/New_York" };
    if (kind === "customer") process.env.GOOGLE_ADS_CUSTOMER_ID = "bad1234567890";
    if (kind === "manager") process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID = "bad9999999999";
    if (kind === "campaign") control.external_campaign_id = "bad222";
    if (kind === "budget") control.external_budget_id = "bad333";
    const fetchImpl = vi.fn();
    const { changeAdvertisingCampaignStatus } = await import("./advertising-controls");
    await expect(changeAdvertisingCampaignStatus(control,"active",fetchImpl)).rejects.toMatchObject({code:"ad_campaign_mapping_invalid"});
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("requires a confirmed Meta pause and readback",async()=>{
    const {changeAdvertisingCampaignStatus}=await import("./advertising-controls");
    const f=vi.fn((_url,options)=>ok(options.method==='GET'?{id:'444',account_id:'111',status:'ACTIVE'}:{}));
    await expect(changeAdvertisingCampaignStatus({platform:"meta_ads",external_campaign_id:"444"},"paused",f)).rejects.toMatchObject({code:"meta_status_unconfirmed"});
  });

});

describe("advertising schedule readiness gate", () => {
  it.each([
    { data: { ready: false, reason: "schedule_inactive" }, error: null },
    { data: { ready: true }, error: null },
    { data: { ready: true, checked_at: new Date(Date.now() - 9 * 60_000).toISOString() }, error: null },
    { data: { ready: true, checked_at: new Date(Date.now() + 60_000).toISOString() }, error: null },
    { data: null, error: null },
  ])("blocks inactive, incomplete or stale safety evidence %#", async (result) => {
    const { requireAdvertisingSafetyReadiness } = await import("./advertising-controls");
    await expect(requireAdvertisingSafetyReadiness({ rpc: vi.fn(async () => result) })).rejects.toMatchObject({code:"ad_safety_schedule_not_ready"});
  });
  it("allows only a recent positive backend check", async () => {
    const { requireAdvertisingSafetyReadiness } = await import("./advertising-controls");
    const rpc = vi.fn(async () => ({data:{ready:true,checked_at:new Date().toISOString()},error:null}));
    await requireAdvertisingSafetyReadiness({ rpc });
    expect(rpc).toHaveBeenCalledWith("website_advertising_safety_readiness");
  });
  it.each([false, true])("blocks unavailable readiness without a provider request: throw=%s", async (throws) => {
    const { requireAdvertisingSafetyReadiness } = await import("./advertising-controls");
    const rpc = vi.fn(async () => { if (throws) throw new Error("network");return {data:null,error:{message:"denied"}}; });
    await expect(requireAdvertisingSafetyReadiness({rpc})).rejects.toMatchObject({code:"ad_safety_readiness_unavailable"});
  });
});
