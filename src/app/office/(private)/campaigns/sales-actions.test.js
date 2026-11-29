// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reviewSalesCampaignOutreach } from "./sales-actions";

const m = vi.hoisted(() => ({ db: null, lookup: vi.fn(), rpc: vi.fn(), insert: vi.fn(), auth: vi.fn(), revalidate: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (...args) => m.revalidate(...args) }));
vi.mock("next/navigation", () => ({ redirect: url => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb: () => m.auth() }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => m.db }));

const campaignId = "11111111-1111-4111-8111-111111111111";
const draftId = "22222222-2222-4222-8222-222222222222";
const prospectId = "33333333-3333-4333-8333-333333333333";
function form(decision = "approve") {
  const data = new FormData();
  for (const [key, value] of Object.entries({ id: campaignId, draft_id: draftId, decision, subject: "QA subject", body_text: "QA body", notes: "QA only" })) data.set(key, value);
  return data;
}
async function result(data = form()) {
  try { await reviewSalesCampaignOutreach(data); } catch (error) {
    expect(error.message).toMatch(/^REDIRECT:/);
    return new URL(error.message.slice("REDIRECT:".length), "https://example.invalid").searchParams;
  }
  throw new Error("Missing redirect");
}

beforeEach(() => {
  m.lookup.mockReset().mockResolvedValue({ data: { id: draftId, prospect_id: prospectId }, error: null });
  m.rpc.mockReset().mockResolvedValue({ data: { reviewed: true }, error: null });
  m.insert.mockReset().mockResolvedValue({ error: null });
  const builder = { select() { return this; }, eq() { return this; }, in() { return this; }, maybeSingle: m.lookup };
  m.db = { rpc: m.rpc, from: vi.fn(table => {
    if (table === "outreach_drafts") return builder;
    if (table === "agent_log") return { insert: m.insert };
    throw new Error(`Unexpected table: ${table}`);
  }) };
  m.auth.mockReset().mockResolvedValue({ db: m.db, user: { email: "qa@example.invalid" } });
});

describe("campaign review and separate history receipts", () => {
  for (const decision of ["approve", "reject"]) {
    it(`confirms a saved ${decision} and records one attributed history entry`, async () => {
      const query = await result(form(decision));
      expect(query.get("result")).toBe("outreach_review_saved");
      expect(query.has("error")).toBe(false);
      expect(query.has("warning")).toBe(false);
      expect(m.rpc).toHaveBeenCalledExactlyOnceWith("review_campaign_outreach", expect.objectContaining({ p_id: draftId, p_decision: decision }));
      expect(m.insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ action: "review_outreach_draft", outcome: "completed", prospect_id: prospectId, decision: expect.objectContaining({ actor: "qa@example.invalid", campaign_id: campaignId, decision }) }));
    });
    for (const failure of ["database", "transport"]) {
      it(`preserves a saved ${decision} when history has a ${failure} failure`, async () => {
        if (failure === "database") m.insert.mockResolvedValue({ error: { code: "PRIVATE_DB_DETAIL" } });
        else m.insert.mockRejectedValue(new Error("PRIVATE_TRANSPORT_DETAIL"));
        const query = await result(form(decision));
        expect(query.get("result")).toBe("outreach_review_saved");
        expect(query.get("warning")).toBe("review_history_unavailable");
        expect(query.has("error")).toBe(false);
        expect(query.toString()).not.toContain("PRIVATE");
        expect(m.rpc).toHaveBeenCalledTimes(1);
        expect(m.insert).toHaveBeenCalledTimes(1);
        expect(m.revalidate).toHaveBeenCalledWith("/office/campaigns");
      });
    }
  }

  it("does not claim a failed review saved, even when its history also fails", async () => {
    m.rpc.mockResolvedValue({ data: null, error: { code: "PRIVATE_REVIEW_DETAIL" } });
    m.insert.mockResolvedValue({ error: { code: "PRIVATE_AUDIT_DETAIL" } });
    const query = await result();
    expect(query.get("error")).toBe("workspace_blocked");
    expect(query.has("result")).toBe(false);
    expect(query.get("warning")).toBe("review_history_unavailable");
    expect(query.toString()).not.toContain("PRIVATE");
  });

  it("marks an unconfirmed review receipt as failed in history", async () => {
    m.rpc.mockResolvedValue({ data: { reviewed: false }, error: null });
    const query = await result();
    expect(query.get("error")).toBe("workspace_blocked");
    expect(m.insert).toHaveBeenCalledWith(expect.objectContaining({ outcome: "failed", error: "campaign_review_blocked" }));
  });

  it("does not review a missing or foreign-campaign draft", async () => {
    m.lookup.mockResolvedValue({ data: null, error: null });
    expect((await result()).get("error")).toBe("workspace_blocked");
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("rejects an invalid decision before reading or mutating a draft", async () => {
    expect((await result(form("send"))).get("error")).toBe("workspace_blocked");
    expect(m.db.from).not.toHaveBeenCalled();
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("keeps Office authorization ahead of every read and mutation", async () => {
    m.auth.mockRejectedValue(new Error("OFFICE_AUTH_REQUIRED"));
    await expect(reviewSalesCampaignOutreach(form())).rejects.toThrow("OFFICE_AUTH_REQUIRED");
    expect(m.db.from).not.toHaveBeenCalled();
    expect(m.rpc).not.toHaveBeenCalled();
  });
});
