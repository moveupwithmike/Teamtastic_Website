"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getOfficeDb } from "@/lib/server/office-auth";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const ERRORS = new Set(["research_review_invalid", "research_review_unavailable", "research_review_changed"]);

export async function completeResearchReview(formData) {
  const { db, user } = await getOfficeDb();
  const id = String(formData.get("task_id") || "").trim();
  const version = String(formData.get("expected_updated_at") || "").trim();
  if (!UUID.test(id) || !TIMESTAMP.test(version) || !Number.isFinite(Date.parse(version))) {
    redirect("/office?error=research_review_invalid#research-reviews");
  }
  if (formData.get("reviewed") !== "yes") redirect("/office?error=research_review_confirmation_required#research-reviews");
  let result;
  try {
    result = await db.rpc("complete_website_research_review", {
      p_task_id: id, p_expected_updated_at: version, p_actor: user.email,
    });
  } catch {
    redirect("/office?error=research_review_failed#research-reviews");
  }
  if (result.error) {
    const code = ERRORS.has(result.error.message) ? result.error.message : "research_review_failed";
    redirect(`/office?error=${code}#research-reviews`);
  }
  const record = result.data;
  if (record?.task_id !== id || !UUID.test(record?.prospect_id || "") || (record.completed !== true && record.already_completed !== true)) {
    redirect("/office?error=research_review_failed#research-reviews");
  }
  revalidatePath("/office");
  revalidatePath(`/office/prospects/${record.prospect_id}`);
  revalidatePath("/office/activity");
  redirect(`/office?success=${record.already_completed ? "research_review_already_completed" : "research_review_completed"}#research-reviews`);
}
