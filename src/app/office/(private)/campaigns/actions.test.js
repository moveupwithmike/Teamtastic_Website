// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { ASSET_FIELDS } from "@/lib/server/office/campaigns";
import { approveCampaign } from "./actions";
const getSupabaseAdmin = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => getSupabaseAdmin() }));
vi.mock("@/lib/server/office-auth", () => ({ requireOfficeUser: async () => ({ email: "owner@example.invalid" }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url) => { throw new Error(`REDIRECT:${url}`); } }));
const id = "11111111-1111-4111-8111-111111111111";
function review(version = "2") {
  const data = new FormData(); data.set("id", id); data.set("version", version);
  for (const key of Object.keys(ASSET_FIELDS)) data.set(key, `Reviewed copy for ${key}`);
  return data;
}
beforeEach(() => getSupabaseAdmin.mockReset());

it("approves only the reviewed settings version and does not send or start research", async () => {
  const db = createSupabaseAdminMock({ tables: { eddie_campaigns: { data: { id }, error: null } } });
  getSupabaseAdmin.mockReturnValue(db);
  await expect(approveCampaign(review())).rejects.toThrow("result=approved");
  const builder = db.from.mock.results[0].value;
  expect(builder.eq).toHaveBeenCalledWith("settings_version", 2);
  expect(builder.is).toHaveBeenCalledWith("approved_at", null);
  expect(db.rpc).not.toHaveBeenCalled();
});

it("rejects an old review rather than showing approval after another owner changed the campaign", async () => {
  const db = createSupabaseAdminMock({ tables: { eddie_campaigns: { data: null, error: null } } });
  getSupabaseAdmin.mockReturnValue(db);
  await expect(approveCampaign(review("1"))).rejects.toThrow("error=review_changed");
});

it.each(["", "0", "-1", "1.5", "invalid"])("rejects an absent or invalid review version %j before a database write", async version => {
  const db = createSupabaseAdminMock(); getSupabaseAdmin.mockReturnValue(db);
  await expect(approveCampaign(review(version))).rejects.toThrow("error=review_changed");
  expect(db.from).not.toHaveBeenCalled();
});
