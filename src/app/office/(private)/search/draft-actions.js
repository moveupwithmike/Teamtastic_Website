"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { audit } from "@/lib/server/office/shared";
import { searchKnownPaths } from "@/lib/server/office/search-pages";
import { weeklySearchDraft, generateSearchDraft, reviewSearchDraft, searchOwner } from "@/lib/server/office/search-drafts";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const route = "/office/search";
async function owner() {
  const user = await requireOfficeUser();
  if (!searchOwner(user)) redirect(route + "?error=owner");
  return user;
}

async function done(action, user, id, result) {
  const ok = ["written","review","approved","rejected","created"].includes(result);
  await audit(action, user, {id,result}, null, ok ? "completed" : "failed", ok ? null : result);
  revalidatePath(route);
  redirect(route + (ok ? "?saved=" : "?error=") + result + "#work-" + id);
}

export async function addBlogTopic(form) {
  const user = await owner();
  const query = String(form.get("query") || "").trim();
  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,100).replace(/^-|-$/g,"");
  if (query.length < 4 || query.length > 180 || !slug || /[\r\n<>@]|https?:/i.test(query)) redirect(route+"?error=invalid_review");
  const target = "/blog/" + slug;
  const kind = searchKnownPaths.includes(target) ? "update" : "article";
  const {data,error} = await getSupabaseAdmin().from("search_content_suggestions").insert({
    fingerprint:createHash("sha256").update("search-console-v1:" + kind + ":" + target).digest("hex"),
    target_path:target, kind, query, title:query,
    brief:"Help a remote team organizer answer this question. Include a concrete example, planning steps and an FAQ. Check for overlap with existing guides.",
    evidence:{source:"owner_topic"},
  }).select("id").single();
  if (error || !data) redirect(route + "?error=" + (error?.code === "23505" ? "duplicate" : "brief_unavailable"));
  await done("create_search_topic", user, data.id, "created");
}

export async function prepareWeeklyBlog() {
  const user = await owner();
  const outcome = await weeklySearchDraft(getSupabaseAdmin(), {
    runtimeToken:(await headers()).get("x-vercel-oidc-token") || "",
  }).catch(() => "schedule_failed");
  const ok = ["written","already_scheduled"].includes(outcome);
  await audit("prepare_weekly_blog",user,{outcome},null,ok ? "completed" : "failed",ok ? null : outcome);
  revalidatePath(route);
  redirect(route + (ok ? "?saved=" : "?error=") + outcome + (ok ? "#briefs" : ""));
}

export async function writeSearchDraft(form) {
  const user = await owner();
  const id = String(form.get("id"));
  if (!uuid.test(id)) redirect(route + "?error=invalid_review");
  const credential = process.env.AI_GATEWAY_API_KEY || (await headers()).get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
  const outcome = await generateSearchDraft(getSupabaseAdmin(), id, user.email, {credential});
  await done("write_search_draft", user, id, outcome);
}

export async function decideSearchDraft(form) {
  const user = await owner();
  const id = String(form.get("id"));
  if (!uuid.test(id) || !uuid.test(String(form.get("revision")))) redirect(route + "?error=invalid_review");
  const outcome = await reviewSearchDraft(getSupabaseAdmin(),user.email,form);
  await done("review_search_draft",user,id,outcome);
}
