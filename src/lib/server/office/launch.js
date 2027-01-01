"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { loadReleaseGuard } from "./release-guard";
import { canManageLaunch } from "./recovery-access";
import { recoverLaunch } from "./recovery";
import { audit, clean } from "./shared";

export async function transitionB2bLaunch(formData) {
  const user = await requireOfficeUser();
  const action = clean(formData.get("launch_action"), 30);
  const reason = clean(formData.get("reason"), 1000) || null;
  if (!["begin_pilot", "enable_proposals", "enable_outbound", "pause", "rollback"].includes(action)) redirect("/office/activation?error=invalid_action");
  if (action !== "pause" && !canManageLaunch(user)) redirect("/office/activation?error=launch_owner_required");
  const db = getSupabaseAdmin();
  let failure;
  if (action === "pause" || action === "rollback") {
    failure = await recoverLaunch(db, action, user.email, reason);
    // Successful recovery is recorded transactionally. An audit transport
    // failure must never mask an uncertain response or prompt an automatic retry.
    if (failure) {
      try {
        await audit("transition_b2b_launch", user, { action }, null, "blocked", failure);
      } catch {
        // Retain the original failure code for the operator.
      }
    }
  } else {
    if (!(await loadReleaseGuard(db)).canActivate) redirect("/office/activation?error=launch_readiness_blocked");
    const rawCap = Number(formData.get("daily_cap"));
    const dailyCap = Number.isFinite(rawCap) ? Math.min(5, Math.max(1, Math.round(rawCap))) : 5;
    const { data, error } = await db.rpc("transition_b2b_launch", { p_action: action, p_actor: user.email, p_reason: reason, p_daily_cap: dailyCap });
    failure = error ? "launch_readiness_blocked" : data?.changed === true ? null : data?.reason || "launch_readiness_blocked";
    await audit("transition_b2b_launch", user, { action, reason, daily_cap: dailyCap, result: data }, null, failure ? "blocked" : "completed", failure);
  }
  revalidatePath("/office/activation");
  revalidatePath("/office/launch");
  revalidatePath("/office/settings");
  revalidatePath("/office/deliverability");
  redirect(failure ? `/office/activation?error=${encodeURIComponent(failure)}` : `/office/activation?success=${action}`);
}
