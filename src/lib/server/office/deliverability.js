"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { canManageLaunch } from "./recovery-access";
import { audit } from "./shared";

export async function resumeOutboundAfterDeliverabilityReview(formData) {
  const user = await requireOfficeUser();
  const keys = ["domains_confirmed", "failures_reviewed", "suppressions_reviewed"];
  if (!keys.every(key => formData.get(key) === "on")) redirect("/office/deliverability?error=resume_checklist_required");
  if (!canManageLaunch(user)) redirect("/office/deliverability?error=launch_owner_required");
  const db = getSupabaseAdmin();
  const review = Object.fromEntries(keys.map(key => [key,true]));
  let failure = "resume_failed";
  try {
    const {data,error} = await db.rpc("eddy_reviewed_resume",{p_actor:user.email,p_review:review});
    if (!error && data?.version === 1 && data.changed === true && data.outbound_auto_paused === false) {
      failure = "";
    } else if (!error && data?.changed === false &&
        ["resume_requires_off","threshold_still_exceeded","resume_checklist_required"].includes(data.reason)) {
      failure = data.reason;
    }
  } catch {
    // Do not retry an operation with an unknown outcome.
  }
  if (failure) {
    await audit("resume_outbound_after_deliverability_review",user,{checklist_confirmed:true},null,"blocked",failure);
  }
  revalidatePath("/office/deliverability");
  revalidatePath("/office/settings");
  revalidatePath("/office/activation");
  redirect(failure ? `/office/deliverability?error=${failure}` : "/office/deliverability?success=resumed");
}
