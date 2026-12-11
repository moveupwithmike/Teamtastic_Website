// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { completeResearchReview } from "./research-review-actions";
const { getUser, getAdmin, rpc, revalidate } = vi.hoisted(() => ({ getUser: vi.fn(), getAdmin: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: getAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: revalidate }));
vi.mock("next/navigation", () => ({ redirect: path => { throw Error(`REDIRECT:${path}`); } }));
const taskId = "10000000-0000-4000-8000-000000000001";
const prospectId = "20000000-0000-4000-8000-000000000001";
const version = "2026-12-11T14:19:03.036020+00:00";
function form(overrides = {}) {
  const f = new FormData();
  for (const [key, value] of Object.entries({ task_id: taskId, expected_updated_at: version, reviewed: "yes", ...overrides })) f.set(key, value);
  return f;
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OFFICE_ALLOWED_EMAILS", "owner@example.invalid");
  getUser.mockResolvedValue({ data: { user: { email: "owner@example.invalid" } }, error: null });
  getAdmin.mockReturnValue({ rpc });
  rpc.mockResolvedValue({ data: { task_id: taskId, prospect_id: prospectId, completed: true, already_completed: false }, error: null });
});
afterEach(() => vi.unstubAllEnvs());

it("authorizes the Office owner and preserves microsecond version precision, ignoring forged actor input", async () => {
  await expect(completeResearchReview(form({ actor: "forged@example.invalid" }))).rejects.toThrow("REDIRECT:/office?success=research_review_completed#research-reviews");
  expect(rpc).toHaveBeenCalledExactlyOnceWith("complete_website_research_review", { p_task_id: taskId, p_expected_updated_at: version, p_actor: "owner@example.invalid" });
  expect(revalidate.mock.calls.map(c => c[0])).toEqual(["/office", `/office/prospects/${prospectId}`, "/office/activity"]);
});
it.each([null, { email: "client@example.invalid", user_metadata: { role: "admin" } }])("blocks a missing or non-owner session before obtaining the privileged database: %j", async user => {
  getUser.mockResolvedValue({ data: { user }, error: null });
  await expect(completeResearchReview(form())).rejects.toThrow("REDIRECT:/office/login");
  expect(getAdmin).not.toHaveBeenCalled();expect(rpc).not.toHaveBeenCalled();
});
it("blocks a failed session verification even with an owner-looking email", async () => {
  getUser.mockResolvedValue({ data: { user: { email: "owner@example.invalid" } }, error: { message: "session invalid" } });
  await expect(completeResearchReview(form())).rejects.toThrow("REDIRECT:/office/login");expect(rpc).not.toHaveBeenCalled();
});
it.each([{task_id:""},{task_id:"another-task"},{expected_updated_at:""},{expected_updated_at:"2026"},{expected_updated_at:"not-a-date"}])("rejects invalid completion data %j", async values => {
  await expect(completeResearchReview(form(values))).rejects.toThrow("error=research_review_invalid");expect(rpc).not.toHaveBeenCalled();
});
it.each(["", "on", "no"])("requires explicit reviewed=yes, not %s", async reviewed => {
  await expect(completeResearchReview(form({ reviewed }))).rejects.toThrow("error=research_review_confirmation_required");expect(rpc).not.toHaveBeenCalled();
});
it.each(["research_review_invalid", "research_review_unavailable", "research_review_changed"])("shows a controlled %s rejection without reporting success", async message => {
  rpc.mockResolvedValue({ data: null, error: { message } });
  await expect(completeResearchReview(form())).rejects.toThrow(`error=${message}`);expect(revalidate).not.toHaveBeenCalled();
});
it.each(["database", "network"])("handles %s failure without exposing private details or claiming completion", async mode => {
  if (mode === "network") rpc.mockRejectedValue(Error("private server details"));
  else rpc.mockResolvedValue({ data: null, error: { message: "private server details" } });
  await expect(completeResearchReview(form())).rejects.toThrow("REDIRECT:/office?error=research_review_failed#research-reviews");expect(revalidate).not.toHaveBeenCalled();
});
it.each([null, {}, {task_id:taskId,prospect_id:prospectId}, {task_id:prospectId,prospect_id:prospectId,completed:true}])("does not treat an absent/mismatched receipt as saved: %j", async data => {
  rpc.mockResolvedValue({ data, error: null });
  await expect(completeResearchReview(form())).rejects.toThrow("error=research_review_failed");
});
it("describes a repeated completion honestly and refreshes the stale card", async () => {
  rpc.mockResolvedValue({ data: { task_id:taskId,prospect_id:prospectId,completed:false,already_completed:true }, error:null });
  await expect(completeResearchReview(form())).rejects.toThrow("success=research_review_already_completed");expect(revalidate).toHaveBeenCalledWith("/office");
});
