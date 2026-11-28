// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CampaignWorkspace } from "./sales-workspace";
vi.mock("server-only", () => ({}));
vi.mock("../../office-ui", () => ({ Card: ({ title, children }) => <section><h2>{title}</h2>{children}</section>, inputClass: "input", formatDate: (value) => value || "—" }));
vi.mock("./sales-actions", () => ({ saveSalesCampaignSettings: vi.fn(), recordCampaignSignal: vi.fn(), recordCampaignCost: vi.fn(), draftPersonalizedOutreach: vi.fn(), generateSavedCampaignAssets: vi.fn(), reviewSalesCampaignOutreach: vi.fn() }));
vi.mock("./campaign-button", () => ({ default: ({ children }) => <button>{children}</button> }));
const campaign = { id: "campaign", approved_at: "2026-11-01" };
const summary = { id: "campaign", research_candidates: 4, contacts: 1, replies: 0, qualified_opportunities: 0, inquiries: 0, meetings: 0, paid_bookings: 0, net_revenue_cents: 0, enrichment_attempts: 1, has_recorded_costs: false };
const contact = { prospect_id: "p1", full_name: "Jordan", company_name: "Example", email_status: "verified", status: "researching", stage: "Verified contact", signals: [], drafts: [], created_at: "2026-11-21" };
describe("campaign workflow presentation", () => {
  it("keeps reporting failures distinct from an empty pipeline", () => {
    const html = renderToStaticMarkup(<CampaignWorkspace campaign={campaign} result={{ error: true }}/>);
    expect(html).toContain("reporting are unavailable");
    expect(html).not.toContain("No campaign contacts yet");
  });
  it("shows unknown costs and fit-only evidence without claiming an interested lead", () => {
    const html = renderToStaticMarkup(<CampaignWorkspace campaign={campaign} result={{ data: { campaigns: [summary], pipeline: [contact] } }}/>);
    expect(html).toContain("Costs unknown");
    expect(html).toContain("No current, reviewed buying or company-activity evidence");
    expect(html).toContain("Draft personalized outreach for review");
    expect(html).toContain("0 inquiries");
  });
  it("does not offer a replacement draft for an approved or contacted prospect", () => {
    for (const row of [{ ...contact, drafts: [{ id: "draft", status: "approved" }] }, { ...contact, last_outbound_at: "2026-11-21" }, { ...contact, status: "suppressed" }]) {
      const html = renderToStaticMarkup(<CampaignWorkspace campaign={campaign} result={{ data: { campaigns: [summary], pipeline: [row] } }}/>);
      expect(html).not.toContain("Draft personalized outreach for review");
    }
  });
});
