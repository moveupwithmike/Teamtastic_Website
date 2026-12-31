"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { audit, clean } from "./shared";

export async function refreshProductionIncidents() {
  const user = await requireOfficeUser();
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc("collect_production_incidents");
  await audit("refresh_production_incidents", user, { result: data, external_actions: false }, null, error ? "failed" : "completed", error?.message);
  revalidatePath("/office/incidents");
  revalidatePath("/office/launch");
  redirect(error ? "/office/incidents?error=refresh_failed" : "/office/incidents?success=refreshed");
}

export async function updateProductionIncident(formData) {
  const user = await requireOfficeUser();
  const db = getSupabaseAdmin();
  const id = clean(formData.get("incident_id"), 50);
  const status = clean(formData.get("status"), 30);
  const note = clean(formData.get("note"), 4000);
  const owner = clean(formData.get("owner"), 120) || "michael";
  const expected = clean(formData.get("expected_updated_at"), 60);
  if (!id || !expected || !["acknowledged", "monitoring", "resolved"].includes(status) || !note) {
    redirect("/office/incidents?error=update_incomplete");
  }
  const { data, error } = await db.rpc("eddy_record_incident_review", {
    p_id: id, p_expected: expected, p_status: status, p_owner: owner, p_note: note, p_actor: user.email,
  });
  const failed = !!error || !data?.updated;
  await audit("update_production_incident", user, { incident_id: id, status, owner },
    data?.prospect_id ?? null, failed ? "failed" : "completed", failed ? "Incident review failed" : null);
  revalidatePath("/office");
  revalidatePath("/office/incidents");
  revalidatePath("/office/launch");
  redirect(failed ? "/office/incidents?error=update_failed" : "/office/incidents?success=updated");
}
