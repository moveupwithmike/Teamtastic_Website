"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { syncSearchConsole } from "@/lib/server/office/search-console";
import { searchKnownPaths } from "@/lib/server/office/search-pages";
import { searchOwner } from "@/lib/server/office/search-drafts";
import { audit, clean } from "@/lib/server/office/shared";

export async function refreshSearchReport() {
  const user = await requireOfficeUser();
  if (!searchOwner(user)) redirect("/office/search?error=owner");
  const result = await syncSearchConsole(getSupabaseAdmin(), { knownPaths: searchKnownPaths });
  await audit("refresh_search_report", user, result, null, result.ok ? "completed" : "failed", result.reason);
  revalidatePath("/office/search");
  redirect("/office/search?" + (result.ok ? "refreshed=1" : "error=sync_failed"));
}

export async function reviewSearchSuggestion(form) {
  const user = await requireOfficeUser();
  if (!searchOwner(user)) redirect("/office/search?error=owner");
  const id = clean(form.get("id"), 36);
  const status = clean(form.get("decision"), 20);
  const title = clean(form.get("title"), 250);
  const brief = clean(form.get("brief"), 12000);
  if (!/^[a-f0-9-]{36}$/i.test(id) || !["approved", "rejected"].includes(status) || !title || !brief) {
    redirect("/office/search?error=invalid_review");
  }
  const { data, error } = await getSupabaseAdmin().from("search_content_suggestions").update({
    status, title, brief, decision_notes: clean(form.get("notes"), 2000) || null,
    decided_by: user.email, decided_at: new Date().toISOString(),
  }).eq("id", id).eq("status", "proposed").select("id").maybeSingle();
  await audit("review_search_suggestion", user, { id, status }, null, error || !data ? "failed" : "completed", error?.code);
  revalidatePath("/office/search");
  redirect("/office/search?" + (error || !data ? "error=review_failed" : "reviewed=1"));
}
