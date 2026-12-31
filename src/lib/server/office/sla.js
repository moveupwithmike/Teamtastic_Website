"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { audit, clean } from "./shared";

export async function refreshHolidaySlaEscalations() {
  const user = await requireOfficeUser();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("escalate_holiday_sla");
  await audit("refresh_holiday_sla_escalations", user, { result: data, external_messages: false }, null, error ? "failed" : "completed", error?.message);
  revalidatePath("/office/sla");
  revalidatePath("/office");
  redirect(error ? "/office/sla?error=escalation_failed" : "/office/sla?success=escalations_refreshed");
}

export async function resolveHolidayEscalation(formData) {
  const user = await requireOfficeUser();
  const db = getSupabaseAdmin();
  const id = clean(formData.get("task_id"), 50);
  if (!id) redirect("/office/sla?error=escalation_missing");
  const { data, error } = await db.rpc("eddy_complete_sla_task", { p_id: id });
  if (!error && !data?.updated) redirect("/office/sla?error=escalation_missing");
  await audit("resolve_holiday_sla_escalation", user, { task_id: id, manual_resolution: true }, data?.prospect_id ?? null, error ? "failed" : "completed", error?.message);
  revalidatePath("/office/sla");
  revalidatePath("/office");
  redirect(error ? "/office/sla?error=resolve_failed" : "/office/sla?success=escalation_resolved");
}
