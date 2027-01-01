// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { afterEach as restoreEnv, beforeEach as ownerEnv } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
vi.mock("server-only", () => ({}));

const getSupabaseAdmin = vi.fn();
const redirect = vi.fn((path) => { throw new Error(`REDIRECT:${path}`); });
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => getSupabaseAdmin() }));
vi.mock("@/lib/server/office-auth", () => ({ requireOfficeUser: () => Promise.resolve({ id:"owner", email: "owner@example.com" }) }));
vi.mock("next/navigation", () => ({ redirect: (path) => redirect(path) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const formData = (entries) => ({ get: (key) => entries[key] ?? null });

describe("transitionB2bLaunch", () => {
  beforeEach(() => { vi.resetModules(); getSupabaseAdmin.mockReset(); });

  it("rejects unknown launch transitions before a database mutation", async () => {
    const db = createSupabaseAdminMock({});
    getSupabaseAdmin.mockReturnValue(db);
    const { transitionB2bLaunch } = await import("./launch");
    await expect(transitionB2bLaunch(formData({ launch_action: "destroy" }))).rejects.toThrow("invalid_action");
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("caps the outbound daily limit before calling the transition RPC", async () => {
    const db = createSupabaseAdminMock({
      tables: { agent_log: () => ({ data: null, error: null }) },
      rpc: {
        get_eddy_release_guard: () => ({ data: {
          version:1,asOf:new Date().toISOString(),run:"r1",state:"passed",signed:true,
          watchClear:true,incidents:0,deals:0,overdue:0,problems:[]
        },error:null }),
        transition_b2b_launch: () => ({ data: { changed: true }, error: null })
      },
    });
    getSupabaseAdmin.mockReturnValue(db);
    const { transitionB2bLaunch } = await import("./launch");
    await expect(transitionB2bLaunch(formData({ launch_action: "enable_outbound", daily_cap: "999" }))).rejects.toThrow("success=enable_outbound");
    expect(db.rpc).toHaveBeenCalledWith("transition_b2b_launch", expect.objectContaining({ p_daily_cap: 5 }));
  });
});

ownerEnv(()=>{ vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID","owner"); vi.stubEnv("EDDY_RETENTION_OWNER_ID","owner"); });
restoreEnv(()=>vi.unstubAllEnvs());
