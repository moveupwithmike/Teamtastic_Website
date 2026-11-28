// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { campaignSettings, reviewedEvidence, prepareSalesCampaignAction, runSalesCampaignAction, preparePersonalizedOutreach, campaignFingerprint, salesWorkspaceContext } from "./sales-workspace";
vi.mock("server-only", () => ({}));
const ID = "12345678-1234-1234-1234-123456789012";
const PROSPECT = "22345678-1234-1234-1234-123456789012";
const SETTINGS = { name: "Holiday People campaign", titles: ["Head of People"], seniorities: ["head"], locations: ["United States"], employee_min: 50, employee_max: 500 };
const campaign = { id: ID, ...campaignSettings(SETTINGS), offer: "Live-hosted virtual team game show", approved_at: "2026-11-01", research_status: "paused", settings_version: 2 };
const now = Date.parse("2026-11-21T12:00:00Z");
const signal = { id: "signal", company_id: "company", source_url: "https://example.com/events", intent_kind: "direct_intent", event_type: "holiday", reviewed_by: "owner", reviewed_at: "2026-11-20", observed_at: "2026-11-20", expires_at: "2026-12-01", evidence: "Company is seeking a hosted virtual holiday party." };

describe("Eddy campaign extensions", () => {
  it("defaults paid enrichment to zero and validates targeting rather than silently widening it", () => {
    expect(campaignSettings(SETTINGS)).toMatchObject({ enrichment_limit: 0, candidate_limit: 10 });
    expect(() => campaignSettings({ ...SETTINGS, employee_max: 20 })).toThrow();
    expect(() => campaignSettings({ ...SETTINGS, titles: [] })).toThrow();
    expect(() => campaignSettings({ ...SETTINGS, excluded_domains: ["https://bad.test/path"] })).toThrow();
    expect(campaignSettings({ ...SETTINGS, excluded_domains: "www.example.com, EXAMPLE.ORG" }).targeting.excluded_domains).toEqual(["example.com", "example.org"]);
  });
  it("excludes expired, unreviewed, seasonal and wrong-company evidence", () => {
    expect(reviewedEvidence([signal], "company", now)).toEqual([signal]);
    for (const change of [{ expires_at: "2026-11-01" }, { reviewed_at: null }, { intent_kind: "seasonal" }, { company_id: "other" }, { observed_at: "2026-11-22" }, { source_url: "javascript:alert(1)" }]) {
      expect(reviewedEvidence([{ ...signal, ...change }], "company", now)).toEqual([]);
    }
  });
  it("prepares a paused, unapproved campaign without writing or running research", async () => {
    const db = createSupabaseAdminMock();
    const result = await prepareSalesCampaignAction(db, { action_type: "create_sales_campaign", ...SETTINGS, offer: campaign.offer, target_page: "/virtual-team-building" });
    expect(result.action).toMatchObject({ type: "create_sales_campaign", settings: { enrichment_limit: 0 } });
    expect(db.from).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("refuses changed campaign settings on confirmation without calling launch controls", async () => {
    const db = createSupabaseAdminMock({ tables: { eddie_campaigns: { data: { ...campaign, settings_version: 3 }, error: null } } });
    await expect(runSalesCampaignAction(db, { email: "owner@example.com" }, "receipt", { type: "start_sales_campaign_research", campaign_id: ID, expected_fingerprint: campaignFingerprint(campaign) })).rejects.toMatchObject({ code: "campaign_changed" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("uses existing research controls without granting any sending permission", async () => {
    const db = createSupabaseAdminMock({ tables: { eddie_campaigns: { data: campaign, error: null } }, rpc: { set_campaign_research: { data: { changed: true }, error: null } } });
    await runSalesCampaignAction(db, { email: "owner@example.com" }, "receipt", { type: "start_sales_campaign_research", campaign_id: ID, expected_fingerprint: campaignFingerprint(campaign) });
    expect(db.rpc).toHaveBeenCalledWith("set_campaign_research", { p_campaign_id: ID, p_enabled: true, p_actor: "owner@example.com" });
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it("marks missing reporting unavailable instead of reporting zero sales", async () => {
    const result = await salesWorkspaceContext(createSupabaseAdminMock());
    expect(result.error).toBeTruthy();
    expect(result.data).toBeNull();
  });
  it("keeps the owner assistant available when optional campaign reporting throws", async () => {
    const result = await salesWorkspaceContext({ rpc: vi.fn().mockRejectedValue(new Error("connection unavailable")) });
    expect(result.data).toBeNull();
    expect(result.error.message).toBe("workspace_unavailable");
  });
  it.each([
    { last_inbound_at: "2026-11-22T10:00:00Z" },
    { last_outbound_at: "2026-11-22T10:00:00Z" },
    { status: "replied" },
    { status: "suppressed" },
    { status: "not_interested" },
    { status: "converted" },
  ])("does not generate a new cold draft after contact or a stop state: %j", async (state) => {
    const db = createSupabaseAdminMock({ tables: { prospects: { data: { id: PROSPECT, metadata: { campaign_id: ID, email_status: "verified" }, ...state }, error: null } } });
    const fetchImpl = vi.fn();
    await expect(preparePersonalizedOutreach(db, campaign, PROSPECT, { credential: "test", fetchImpl })).rejects.toMatchObject({ code: "campaign_draft_unavailable" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("generates a review-only draft using role fit when evidence is absent", async () => {
    const db = createSupabaseAdminMock({ tables: { prospects: { data: { id: PROSPECT, company_id: "company", job_title: "Head of People", metadata: { campaign_id: ID, email_status: "verified" }, companies: { name: "Example", signals: [] } }, error: null } } });
    const fetchImpl = vi.fn(async (_url, options) => {
      const body = JSON.parse(String(options.body));
      expect(JSON.parse(body.messages[0].content).evidence).toBeNull();
      expect(body.system).toContain("Do not invent buying intent");
      return Response.json({ content: [{ type: "tool_use", name: "outreach", input: { subject: "Team event idea", body: "Would a live-hosted team game show be useful for your team?", evidence_id: "" } }] });
    });
    const draft = await preparePersonalizedOutreach(db, campaign, PROSPECT, { credential: "test", fetchImpl });
    expect(draft).toMatchObject({ prospect_id: PROSPECT, signal_id: null });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("rejects invented evidence citations returned by the model", async () => {
    const db = createSupabaseAdminMock({ tables: { prospects: { data: { id: PROSPECT, metadata: { campaign_id: ID, email_status: "verified" }, companies: { name: "Example", signals: [] } }, error: null } } });
    await expect(preparePersonalizedOutreach(db, campaign, PROSPECT, { credential: "test", fetchImpl: async () => Response.json({ content: [{ type: "tool_use", name: "outreach", input: { subject: "Hello", body: "I saw you were seeking a holiday provider last week.", evidence_id: "invented" } }] }) })).rejects.toMatchObject({ code: "campaign_draft_invalid" });
  });
});
