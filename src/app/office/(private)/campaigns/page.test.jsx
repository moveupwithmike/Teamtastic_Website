// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import CampaignsPage from "./page";

const m = vi.hoisted(() => ({ db: null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/office-auth", () => ({ requireOfficeUser: async () => ({ email: "qa@example.invalid" }) }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => m.db }));
vi.mock("../../office-ui", () => ({ Card: ({ title, children }) => <section><h2>{title}</h2>{children}</section>, formatDate: value => value || "—", inputClass: "input" }));
vi.mock("./actions", () => ({ approveCampaign: vi.fn(), generateCampaign: vi.fn(), setCampaignResearch: vi.fn(), refreshCampaignConnections: vi.fn() }));
vi.mock("./sales-workspace", () => ({ CampaignSettings: () => null, CampaignWorkspace: () => null }));
vi.mock("../distribution/render-video-recorder", () => ({ default: () => null }));
vi.mock("./campaign-button", () => ({ default: ({ children }) => <button>{children}</button> }));

beforeEach(() => { m.db = createSupabaseAdminMock(); });
const render = async query => renderToStaticMarkup(await CampaignsPage({ searchParams: Promise.resolve(query) }));

it("shows a confirmed review save separately from email delivery", async () => {
  const html = await render({ result: "outreach_review_saved" });
  expect(html).toContain("Your outreach review was saved");
  expect(html).toContain("This action did not send an email");
  expect(html).not.toContain("could not be recorded");
});

it("warns about missing history without telling the owner to repeat a saved review", async () => {
  const html = await render({ result: "outreach_review_saved", warning: "review_history_unavailable" });
  expect(html).toContain('role="status"');
  expect(html).toContain('role="alert"');
  expect(html).toContain("Your review remains saved; do not submit it again");
  expect(html).not.toContain("The change could not be saved");
});

it("does not claim success when both review and history failed", async () => {
  const html = await render({ error: "workspace_blocked", warning: "review_history_unavailable" });
  expect(html).toContain("The change could not be saved");
  expect(html).toContain("history entry could not be recorded either");
  expect(html).toContain("Check the current draft before trying again");
  expect(html).not.toContain("Your outreach review was saved");
  expect(html).not.toContain("Your review remains saved");
});

it("preserves the existing status for other campaign changes", async () => {
  const html = await render({ result: "workspace_saved" });
  expect(html).toContain("Saved. Outreach drafts still require review before sending");
  expect(html).not.toContain("Your outreach review was saved");
});
