import { beforeEach, expect, it, vi } from "vitest";
const { insert, requireOfficeUser } = vi.hoisted(() => ({ insert: vi.fn(), requireOfficeUser: vi.fn() }));
vi.mock("@/lib/server/office-auth", () => ({ requireOfficeUser }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => ({ from: () => ({ insert }) }) }));
vi.mock("next/navigation", () => ({ redirect: (path) => { throw new Error(`redirect:${path}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./shared", () => ({ audit: vi.fn(), clean: (value, length) => String(value ?? "").trim().slice(0, length) }));
vi.mock("./social-shared", () => ({ SOCIAL_PLATFORMS: ["linkedin", "instagram", "facebook", "x", "reddit"] }));
import { createSocialAccount } from "./social-accounts";
beforeEach(() => {
  vi.clearAllMocks();
  requireOfficeUser.mockResolvedValue({ email: "owner@example.invalid" });
  insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "qa", status: "disconnected" }, error: null }) }) });
});
it("saves an unconnected account without optional credentials using the real database defaults", async () => {
  const form = new FormData(); form.set("platform", "linkedin"); form.set("account_name", "QA page");
  await expect(createSocialAccount(form)).rejects.toThrow("success=created");
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ account_type: "company_page", credentials: {}, status: "disconnected" }));
  expect(insert.mock.calls[0][0]).toHaveProperty("write_enabled", false);
});
it("requires owner authorisation before reading or saving an account", async () => {
  requireOfficeUser.mockRejectedValueOnce(new Error("unauthorised"));
  await expect(createSocialAccount(new FormData())).rejects.toThrow("unauthorised");
  expect(insert).not.toHaveBeenCalled();
});
