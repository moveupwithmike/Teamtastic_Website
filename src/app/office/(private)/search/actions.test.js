// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());
const user = { id: "owner", email: "owner@example.com" };
const requireOfficeUser = vi.fn();
const getSupabaseAdmin = vi.fn();
vi.mock("@/lib/server/office-auth", () => ({ requireOfficeUser: () => requireOfficeUser() }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => getSupabaseAdmin() }));
vi.mock("@/lib/server/office/shared", () => ({
  clean: (value, max) => String(value || "").trim().slice(0, max),
  audit: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (path) => { throw new Error("REDIRECT:" + path); } }));
const { reviewSearchSuggestion } = await import("./actions");
const form = () => {
  const values = new FormData();
  values.set("id", "83d566d5-c6b5-4152-8cc8-ee353b853ab8");
  values.set("decision", "approved");
  values.set("title", "Edited icebreaker guide");
  values.set("brief", "Add examples for groups of 20.");
  return values;
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("EDDY_SEO_OWNER_EMAIL",user.email);
  requireOfficeUser.mockResolvedValue(user);
});

describe("Search content review", () => {
  it("requires an Office session before accessing review data", async () => {
    requireOfficeUser.mockRejectedValue(new Error("unauthorized"));
    await expect(reviewSearchSuggestion(form())).rejects.toThrow("unauthorized");
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });
  it("saves owner edits and approval only while the suggestion is proposed", async () => {
    const db = createSupabaseAdminMock({ tables: { search_content_suggestions: { data: { id: "saved" }, error: null } } });
    getSupabaseAdmin.mockReturnValue(db);
    await expect(reviewSearchSuggestion(form())).rejects.toThrow("REDIRECT:/office/search?reviewed=1");
    const builder = db.from.mock.results[0].value;
    expect(builder.eq).toHaveBeenCalledWith("status", "proposed");
    expect(builder.update).toHaveBeenCalledWith(expect.objectContaining({
      title: "Edited icebreaker guide", brief: "Add examples for groups of 20.",
      status: "approved", decided_by: user.email,
    }));
    expect(builder.update.mock.calls[0][0]).not.toHaveProperty("evidence");
    expect(db.from.mock.calls.map(([table]) => table)).toEqual(["search_content_suggestions"]);
  });
  it("reports a conflict when another review already changed the suggestion", async () => {
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock());
    await expect(reviewSearchSuggestion(form())).rejects.toThrow("REDIRECT:/office/search?error=review_failed");
  });
});
