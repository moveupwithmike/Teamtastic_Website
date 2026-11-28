"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { hashKey, rateLimited } from "@/lib/server/rate-limit";
import { buildVoiceContext } from "@/lib/server/office/social-voice";
import {
  ASSET_FIELDS, buyerSignalQuery, CAMPAIGN_PATH, draftCampaignAssets,
  isCampaignId, LANDING_PAGES, publicSignalUrl, validateCampaignAssets,
} from "@/lib/server/office/campaigns";

function openCampaign(id, result) {
  const params = new URLSearchParams(result);
  if (isCampaignId(id)) params.set("id", id);
  redirect(`${CAMPAIGN_PATH}?${params}`);
}

export async function refreshCampaignConnections(formData) {
  await requireOfficeUser();
  const id = formData.get("id");
  const db = getSupabaseAdmin();
  const { error } = await db.rpc("queue_sales_provider_check");
  openCampaign(id, error ? { error: "connection_check_failed" } : { result: "connections_queued" });
}

export async function generateCampaign(formData) {
  const user = await requireOfficeUser();
  const id = formData.get("request_id");
  const signalId = formData.get("signal_id");
  const offer = String(formData.get("offer") || "").trim();
  const landingPath = formData.get("landing_path");
  if (!isCampaignId(id) || (signalId && !isCampaignId(signalId)) || offer.length < 10 || offer.length > 1200
    || !LANDING_PAGES.some(([path]) => path === landingPath)) {
    openCampaign(null, { error: "invalid_offer" });
  }

  const db = getSupabaseAdmin();
  const existing = await db.from("eddie_campaigns").select("id").eq("id", id).maybeSingle();
  if (existing.error) openCampaign(null, { error: "unavailable" });
  if (existing.data) openCampaign(id, {});
  if (rateLimited(hashKey("eddie-campaign", user.id || user.email), { windowMs: 60_000, max: 5 })) {
    openCampaign(null, { error: "slow_down" });
  }

  const { data: signal, error } = signalId
    ? await buyerSignalQuery(db).eq("id", signalId).maybeSingle()
    : { data: null, error: null };
  const source = publicSignalUrl(signal?.source_url);
  if (signalId && (error || !source)) openCampaign(null, { error: "invalid_signal" });

  let assets;
  const evidence = {
    title: signal?.title?.slice(0, 240) || "Owner-selected Teamtastic offer",
    excerpt: signal?.excerpt?.slice(0, 1300) || "No external buyer intent claimed. Prepare content from the supplied offer only.",
    category: signal?.intent_category || "owner_offer",
  };
  try {
    const requestHeaders = await headers();
    const credential = process.env.AI_GATEWAY_API_KEY || requestHeaders.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
    const voice = await buildVoiceContext(db);
    const approvedVoice = Object.fromEntries(Object.entries(voice).map(([key, entries]) => [
      key, entries.slice(0, 8).map(({ body, examples }) => ({ body: body.slice(0, 450), examples: JSON.stringify(examples ?? []).slice(0, 380) })),
    ]));
    assets = await draftCampaignAssets({ offer, signal: evidence, voice: approvedVoice, credential });
  } catch {
    openCampaign(null, { error: "generation_failed" });
  }

  const { error: saveError } = await db.from("eddie_campaigns").upsert({
    id,
    offer,
    landing_path: landingPath,
    signal_id: signalId || null,
    signal_url: source,
    signal_summary: evidence.title || evidence.excerpt,
    assets,
    created_by: user.email,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (saveError) openCampaign(null, { error: "unavailable" });

  revalidatePath(CAMPAIGN_PATH);
  openCampaign(id, { result: "drafted" });
}

export async function setCampaignResearch(formData) {
  const user = await requireOfficeUser();
  const id = formData.get("id");
  const enabled = formData.get("enabled") === "true";
  if (!isCampaignId(id)) openCampaign(null, { error: "unavailable" });
  const { error } = await getSupabaseAdmin().rpc("set_campaign_research", {
    p_campaign_id: id, p_enabled: enabled, p_actor: user.email,
  });
  revalidatePath(CAMPAIGN_PATH);
  revalidatePath("/office/activation");
  openCampaign(id, error ? { error: "research_blocked" } : { result: enabled ? "researching" : "paused" });
}

export async function approveCampaign(formData) {
  const user = await requireOfficeUser();
  const id = formData.get("id");
  if (!isCampaignId(id)) openCampaign(null, { error: "unavailable" });
  const version = Number(formData.get("version"));
  if (!Number.isSafeInteger(version) || version < 1) openCampaign(id, { error: "review_changed" });
  let assets;
  try {
    assets = validateCampaignAssets(Object.fromEntries(Object.keys(ASSET_FIELDS).map((key) => [key, formData.get(key)])));
  } catch {
    openCampaign(id, { error: "invalid_assets" });
  }

  // Saving the exact reviewed assets and approving them is a single, conditional write.
  const { data, error } = await getSupabaseAdmin().from("eddie_campaigns")
    .update({ assets, approved_by: user.email, approved_at: new Date().toISOString() })
    .eq("id", id).eq("settings_version", version).is("approved_at", null).select("id").maybeSingle();
  if (error) openCampaign(id, { error: "unavailable" });
  revalidatePath(CAMPAIGN_PATH);
  openCampaign(id, data ? { result: "approved" } : { error: "review_changed" });
}
