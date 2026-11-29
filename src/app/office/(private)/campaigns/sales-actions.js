"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/server/office/shared";
import { getOfficeDb } from "@/lib/server/office-auth";
import { zonedWallTimeToUtc } from "@/lib/server/booking-time";
import { hashKey, rateLimited } from "@/lib/server/rate-limit";
import { campaignSettings, EVENT_TYPES, INTENT_KINDS, preparePersonalizedOutreach, validEvidenceUrl } from "@/lib/server/office/sales-workspace";
import { isCampaignId, draftCampaignAssets } from "@/lib/server/office/campaigns";
import { buildVoiceContext } from "@/lib/server/office/social-voice";

function easternInput(value) {
  const parts = String(value || "").split("T");
  if (parts.length !== 2 || !/^\d{4}-\d{2}-\d{2}$/.test(parts[0]) || !/^\d{2}:\d{2}$/.test(parts[1])) throw new Error("invalid_date");
  return zonedWallTimeToUtc(parts[0], parts[1], "America/New_York").toISOString();
}

function finish(id, ok, { review = false, historyRecorded = true } = {}) {
  revalidatePath("/office/campaigns");
  revalidatePath("/office/roi");
  revalidatePath("/office");
  const query = new URLSearchParams({ id: isCampaignId(id) ? id : "", [ok ? "result" : "error"]: ok ? (review ? "outreach_review_saved" : "workspace_saved") : "workspace_blocked" });
  if (!historyRecorded) query.set("warning", "review_history_unavailable");
  redirect(`/office/campaigns?${query}`);
}

export async function saveSalesCampaignSettings(form) {
  const { db, user } = await getOfficeDb();
  const id = form.get("id");
  let ok = false;
  try {
    if (!isCampaignId(id)) throw new Error("invalid_id");
    const settings = campaignSettings(Object.fromEntries(form.entries()));
    const { data, error } = await db.rpc("save_eddie_campaign_settings", { p_id: id, p_version: Number(form.get("version")), p_settings: settings, p_actor: user.email });
    ok = !error && data?.saved === true;
  } catch { /* Return a stable, private error. */ }
  finish(id, ok);
}

export async function recordCampaignSignal(form) {
  const { db, user } = await getOfficeDb();
  const id = form.get("id");
  const companyId = form.get("company_id");
  let ok = false;
  try {
    const url = validEvidenceUrl(form.get("source_url"));
    const kind = String(form.get("intent_kind"));
    const event = String(form.get("event_type"));
    const evidence = String(form.get("evidence") || "").trim();
    if (!isCampaignId(id) || !isCampaignId(companyId) || !url || !INTENT_KINDS.includes(kind) || !EVENT_TYPES.includes(event) || evidence.length < 20 || evidence.length > 2000) throw new Error("invalid_evidence");
    const { data: member, error: memberError } = await db.from("eddie_campaign_pipeline").select("company_id").eq("campaign_id", id).eq("company_id", companyId).limit(1);
    if (memberError || !member?.length) throw new Error("company_not_in_campaign");
    const { data, error } = await db.rpc("record_eddie_event_signal", { p_id: form.get("request_id"), p_company_id: companyId, p_kind: kind, p_event: event, p_url: url, p_evidence: evidence,
      p_observed: easternInput(form.get("observed_at")), p_expires: easternInput(form.get("expires_at")), p_actor: user.email });
    ok = !error && data?.saved === true;
  } catch { /* Invalid or expired evidence is never silently accepted. */ }
  finish(id, ok);
}

export async function recordCampaignCost(form) {
  const { db, user } = await getOfficeDb();
  const id = form.get("id");
  const requestId = form.get("request_id");
  const category = form.get("category");
  const amount = String(form.get("amount") || "");
  const reference = String(form.get("reference") || "").trim();
  const date = String(form.get("incurred_on") || "");
  let ok = false;
  if (isCampaignId(id) && isCampaignId(requestId) && ["enrichment", "ai", "email", "other"].includes(String(category))
    && /^\d{1,6}(\.\d{1,2})?$/.test(amount) && reference.length >= 3 && reference.length <= 300 && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))) {
    const { error } = await db.from("eddie_campaign_costs").upsert({ id: requestId, campaign_id: id, category, amount_cents: Math.round(Number(amount) * 100), reference, incurred_on: date, recorded_by: user.email }, { onConflict: "campaign_id,category,incurred_on,reference", ignoreDuplicates: true });
    ok = !error;
  }
  finish(id, ok);
}

export async function draftPersonalizedOutreach(form) {
  const { db, user } = await getOfficeDb();
  const id = form.get("id");
  let ok = false;
  try {
    if (!isCampaignId(id) || rateLimited(hashKey("eddie-personalize", user.id || user.email), { windowMs: 60_000, max: 5 })) throw new Error("draft_blocked");
    const { data: campaign, error } = await db.from("eddie_campaigns").select("*").eq("id", id).maybeSingle();
    if (error || !campaign) throw new Error("campaign_missing");
    const requestHeaders = await headers();
    const credential = process.env.AI_GATEWAY_API_KEY || requestHeaders.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
    const draft = await preparePersonalizedOutreach(db, campaign, form.get("prospect_id"), { credential });
    const { data, error: saveError } = await db.rpc("save_eddie_personalized_draft", { p_campaign_id: id, p_prospect_id: draft.prospect_id, p_version: campaign.settings_version,
      p_subject: draft.subject, p_body: draft.body, p_signal_id: draft.signal_id, p_fingerprint: draft.fingerprint, p_actor: user.email });
    ok = !saveError && data?.saved === true;
  } catch { /* Fail closed; never fall back to sending. */ }
  finish(id, ok);
}

export async function generateSavedCampaignAssets(form) {
  const { db, user } = await getOfficeDb();
  const id = form.get("id");
  let ok = false;
  try {
    if (!isCampaignId(id) || rateLimited(hashKey("eddie-campaign", user.id || user.email), { windowMs: 60_000, max: 5 })) throw new Error("blocked");
    const { data: campaign, error } = await db.from("eddie_campaigns").select("*").eq("id", id).is("approved_at", null).maybeSingle();
    if (error || !campaign) throw new Error("missing");
    const requestHeaders = await headers();
    const credential = process.env.AI_GATEWAY_API_KEY || requestHeaders.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
    const assets = await draftCampaignAssets({ offer: campaign.offer, signal: { category: "owner_offer", excerpt: "No external buying intent claimed." }, voice: await buildVoiceContext(db), credential });
    const { data, error: saveError } = await db.from("eddie_campaigns").update({ assets }).eq("id", id).is("approved_at", null).eq("settings_version", campaign.settings_version).select("id").maybeSingle();
    ok = !saveError && Boolean(data);
  } catch { /* The previous asset bundle remains intact on failure. */ }
  finish(id, ok);
}

export async function reviewSalesCampaignOutreach(form) {
  const { db, user } = await getOfficeDb();
  const id = form.get("id");
  const draftId = form.get("draft_id");
  const decision = String(form.get("decision"));
  let ok = false;
  let historyRecorded = true;
  if (isCampaignId(id) && isCampaignId(draftId) && ["approve", "reject"].includes(decision)) {
    const { data: draft, error } = await db.from("outreach_drafts").select("id,prospect_id").eq("id", draftId).eq("campaign_id", id).in("status", ["review", "draft"]).maybeSingle();
    if (!error && draft) {
      const result = await db.rpc("review_campaign_outreach", { p_id: draftId, p_decision: decision, p_subject: String(form.get("subject") || "").trim().slice(0, 300),
        p_body: String(form.get("body_text") || "").trim().slice(0, 10000), p_notes: String(form.get("notes") || "").slice(0, 1000), p_actor: user.email });
      ok = !result.error && result.data?.reviewed === true;
      // The review RPC is already settled. A separate history failure must
      // not turn a saved approval/rejection into a generic save failure.
      try {
        const receipt = await audit("review_outreach_draft", user, { draft_id: draftId, campaign_id: id, decision }, draft.prospect_id, ok ? "completed" : "failed", ok ? null : "campaign_review_blocked");
        historyRecorded = receipt?.recorded === true;
      } catch {
        historyRecorded = false;
      }
    }
  }
  revalidatePath("/office");
  finish(id, ok, { review: true, historyRecorded });
}
