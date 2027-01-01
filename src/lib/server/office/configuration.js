"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { canManageLaunch } from "./recovery-access";
import { audit, clean } from "./shared";


export async function updateSystemConfig(formData) {
  const user = await requireOfficeUser();

  const dailyCapRaw = Number(formData.get("daily_prospecting_cap"));
  const proposalCapRaw = Number(formData.get("daily_proposal_cap"));
  const organicCapRaw = Number(formData.get("organic_daily_opportunity_cap"));
  const organicScoreRaw = Number(formData.get("organic_min_draft_score"));
  const scope = clean(formData.get("settings_scope"), 30);
  if (!["organic","proposal","prospecting"].includes(scope)) redirect("/office/settings?error=invalid_action");
  if (["resume_sending","proposal_email_enabled","prospecting_enabled","sequence_followups_enabled"].some(key => formData.get(key) != null)) {
    redirect("/office/settings?error=controlled_activation_required");
  }
  if (scope !== "organic") {
    if (!canManageLaunch(user)) redirect("/office/settings?error=launch_owner_required");
    const key = scope === "proposal" ? "daily_proposal_cap" : "daily_prospecting_cap";
    const cap = scope === "proposal" ? proposalCapRaw : dailyCapRaw;
    if (!String(formData.get(key) ?? "").trim() || !Number.isSafeInteger(cap) || cap < 0 || cap > (scope === "proposal" ? 50 : 500)) {
      redirect("/office/settings?error=settings_save_failed");
    }
  }
  const update = scope === "organic" ? {
    organic_reddit_commercial_approval_confirmed: formData.get("organic_reddit_commercial_approval_confirmed") === "on",
    organic_research_enabled: formData.get("organic_reddit_commercial_approval_confirmed") === "on" && formData.get("organic_research_enabled") === "on",
    organic_scoring_enabled: formData.get("organic_scoring_enabled") === "on",
    organic_drafting_enabled: formData.get("organic_drafting_enabled") === "on",
    organic_attribution_enabled: formData.get("organic_attribution_enabled") === "on",
    organic_daily_opportunity_cap: Number.isFinite(organicCapRaw) ? Math.min(250, Math.max(0, Math.round(organicCapRaw))) : 25,
    organic_min_draft_score: Number.isFinite(organicScoreRaw) ? Math.min(100, Math.max(0, Math.round(organicScoreRaw))) : 80,
    updated_by: user.email,
  } : scope === "proposal" ? {
    ...(formData.get("disable_proposals") === "on" ? {proposal_email_enabled:false} : {}),
    daily_proposal_cap: Number.isFinite(proposalCapRaw) ? Math.min(50, Math.max(0, Math.round(proposalCapRaw))) : 10,
    updated_by: user.email,
  } : {
    prospecting_from_email: clean(formData.get("prospecting_from_email"), 320) || null,
    ...(formData.get("disable_prospecting") === "on" ? {prospecting_enabled:false,sequence_followups_enabled:false} : {}),
    daily_prospecting_cap: Number.isFinite(dailyCapRaw) ? Math.min(500, Math.max(0, Math.round(dailyCapRaw))) : 5,
    ...(formData.get("disable_followups") === "on" ? {sequence_followups_enabled:false} : {}),
    updated_by: user.email,
  };
  const db = getSupabaseAdmin();
  const write = db.from("system_config").update(update).eq("id", true);
  // Match the current limit atomically. A stale settings form must never raise a cap.
  const { error } = scope === "organic" ? await write :
    await write.gte(scope === "proposal" ? "daily_proposal_cap" : "daily_prospecting_cap",
      scope === "proposal" ? proposalCapRaw : dailyCapRaw).select("id").single();
  let sourceError = null;
  if (!error && scope === "organic") {
    const sourceUpdate = await db.from("organic_sources").update({
      enabled: update.organic_reddit_commercial_approval_confirmed && update.organic_research_enabled,
      updated_at: new Date().toISOString(),
    }).eq("source_key", "reddit-approved-api");
    sourceError = sourceUpdate.error;
  }
  await audit("update_system_config", user, update, null, error || sourceError ? "failed" : "completed", error?.message || sourceError?.message);
  if (error || sourceError) redirect("/office/settings?error=settings_save_failed");
  revalidatePath("/office/activation");
  revalidatePath("/office/deliverability");
  revalidatePath("/office/settings");
  redirect("/office/settings?success=1");
}
