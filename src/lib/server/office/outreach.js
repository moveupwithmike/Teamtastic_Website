"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { audit, clean } from "./shared";


export async function reviewOutreachDraft(formData) {
  const user = await requireOfficeUser();
  const id = clean(formData.get("id"), 50);
  const decision = clean(formData.get("decision"), 20);
  if (!id || !["approve", "reject"].includes(decision)) return;

  const db = getSupabaseAdmin();
  const { data: existing, error: readError } = await db.from("outreach_drafts").select("id,prospect_id,status").eq("id", id).single();
  if (readError || !existing || !["draft", "review"].includes(existing.status)) return;

  const { error } = await db.rpc("review_campaign_outreach", {
    p_id: id, p_decision: decision,
    p_subject: clean(formData.get("subject"), 300),
    p_body: clean(formData.get("body_text"), 10000),
    p_notes: clean(formData.get("notes"), 1000) || null, p_actor: user.email,
  });
  await audit("review_outreach_draft", user, { draft_id: id, decision }, existing.prospect_id, error ? "failed" : "completed", error?.message);
  revalidatePath("/office");
}
