import "server-only";
import { EddieError } from "./eddie-error";

export const ENRICHMENT_ACTION_TYPES = ["prepare_apollo_contact_enrichment", "run_approved_apollo_enrichment", "recover_apollo_enrichment_result"];

async function policy(db) {
  const { data, error } = await db.from("system_config").select("master_enabled,manual_apollo_enrichment_enabled,manual_apollo_enrichment_credit_cost,manual_apollo_enrichment_rate_verified_at").eq("id", true).maybeSingle();
  const time = Date.parse(data?.manual_apollo_enrichment_rate_verified_at || "");
  if (error || !data?.master_enabled || data.manual_apollo_enrichment_credit_cost !== 1 || !Number.isFinite(time) || time > Date.now() || Date.now() - time > 86400000) throw new EddieError("manual_enrichment_rate_unverified", 409);
  return data;
}

export async function enrichmentContextSlice(db) {
  const [settings, candidates, requests] = await Promise.all([
    db.from("system_config").select("manual_apollo_enrichment_enabled,manual_apollo_enrichment_credit_cost,manual_apollo_enrichment_rate_verified_at").eq("id", true).maybeSingle(),
    db.from("apollo_candidates").select("id,first_name,job_title,company_name,status,discovery_query,updated_at").in("status", ["discovered", "selected"]).order("created_at", { ascending: false }).limit(5),
    db.from("manual_apollo_enrichments").select("id,candidate_id,purpose,status,max_credits,result,last_error,expires_at,updated_at").order("created_at", { ascending: false }).limit(5),
  ]);
  const error = settings.error || candidates.error || requests.error;
  return { data: error ? null : {
    policy: settings.data,
    candidates: (candidates.data || []).filter(c => c.discovery_query?.protected_search_id),
    requests: (requests.data || []).map(r => ({ ...r, review_url: r.result?.prospect_id ? `/office/prospects/${r.result.prospect_id}` : null })),
    restrictions: "One owner-approved US work contact, at most one standard provider attempt per day, one reserved credit. Phones, personal reveal and waterfall disabled. No sending or automated enrichment. Actual billing is unverified. Saved responses may be finalized without resubmission; uncertain requests cannot retry.",
  }, error };
}

export async function prepareEnrichmentAction(db, input) {
  const type = input.action_type;
  if (type === "prepare_apollo_contact_enrichment") {
    const settings = await policy(db);
    const purpose = String(input.business_purpose || "").trim().slice(0, 1000);
    if (input.max_credits !== 1 || purpose.length < 20) throw new EddieError("manual_enrichment_details_invalid", 409);
    const { data: candidate, error } = await db.from("apollo_candidates").select("id,apollo_person_id,first_name,job_title,company_name,status,discovery_query,updated_at").eq("id", input.target_id).maybeSingle();
    if (error || !candidate || !["discovered", "selected"].includes(candidate.status) || !candidate.discovery_query?.protected_search_id) throw new EddieError("manual_enrichment_candidate_unavailable", 409);
    return {
      action: { type, candidate_id: candidate.id, candidate_updated_at: candidate.updated_at, rate_verified_at: settings.manual_apollo_enrichment_rate_verified_at, max_credits: 1, purpose },
      confirmation: {
        title: "Approve one contact for enrichment",
        details: [candidate.first_name || "Research candidate", candidate.job_title || "Role unavailable", candidate.company_name || "Company unavailable", purpose,
          "Maximum reserved budget: 1 Apollo credit; exactly one contact and one provider attempt.",
          "Standard provider rate must have been verified within 24 hours. Actual account billing is not returned or guaranteed by this approval.",
          "No phones, personal-email reveal, waterfall, sending or automatic activation. This confirmation saves approval only; running needs a second confirmation."],
      },
    };
  }
  if (type === "run_approved_apollo_enrichment" || type === "recover_apollo_enrichment_result") {
    const { data: request, error } = await db.from("manual_apollo_enrichments").select("id,candidate_id,status,purpose,max_credits,expires_at,updated_at").eq("id", input.target_id).maybeSingle();
    const expected = type === "recover_apollo_enrichment_result" ? "accepted" : "approved";
    if (error || !request || request.status !== expected) throw new EddieError("manual_enrichment_request_unavailable", 409);
    if (type === "run_approved_apollo_enrichment") {
      const settings = await policy(db);
      if (!settings.manual_apollo_enrichment_enabled || Date.parse(request.expires_at) <= Date.now()) throw new EddieError("manual_enrichment_disabled_or_expired", 409);
    }
    return {
      action: { type, request_id: request.id, expected_updated_at: request.updated_at },
      confirmation: {
        title: type === "recover_apollo_enrichment_result" ? "Recover the saved contact result" : "Run this one-contact enrichment",
        details: [request.purpose, `Request: ${request.id}`, type === "recover_apollo_enrichment_result"
          ? "Use the saved response only; no provider request or additional lookup credits. Contact capture/scoring may be finalized."
          : "At most one provider request for one contact, with 1 credit reserved under the verified standard rate. Any uncertain result is held; no automatic retry.",
        "Captured contacts remain research seeds for human review. No message, campaign activation or marketing is approved."], dangerous: type !== "recover_apollo_enrichment_result",
      },
    };
  }
  throw new EddieError("action_not_allowed", 400);
}

export async function runConfirmedEnrichmentAction(db, user, receiptId, action) {
  if (action.type === "prepare_apollo_contact_enrichment") {
    const { data, error } = await db.rpc("approve_manual_apollo_enrichment", {
      p_candidate_id: action.candidate_id, p_candidate_updated_at: action.candidate_updated_at,
      p_rate_verified_at: action.rate_verified_at, p_max_credits: action.max_credits,
      p_purpose: action.purpose, p_receipt_id: receiptId, p_actor: user.email,
    });
    if (error || !data?.id || data.status !== "approved") throw new EddieError("manual_enrichment_approval_failed", 409);
    return { message: "Saved approval for one contact. No provider lookup has run; a separate run confirmation is required.", record: data };
  }
  if (action.type === "run_approved_apollo_enrichment") {
    const { data, error } = await db.rpc("queue_manual_apollo_enrichment", {
      p_request_id: action.request_id, p_expected_updated_at: action.expected_updated_at,
      p_receipt_id: receiptId, p_actor: user.email,
    });
    if (error || !data?.queued) throw new EddieError("manual_enrichment_queue_failed", 409);
    return { message: "Queued this one-contact lookup only. Completion and billing are not yet verified; no sending or automatic enrichment was enabled.", record: data };
  }
  if (action.type === "recover_apollo_enrichment_result") {
    const { data: request, error: readError } = await db.from("manual_apollo_enrichments").select("status,updated_at,approved_by").eq("id", action.request_id).maybeSingle();
    if (readError || request?.status !== "accepted" || request.updated_at !== action.expected_updated_at || request.approved_by !== user.email.toLowerCase()) throw new EddieError("manual_enrichment_request_changed", 409);
    const { data, error } = await db.rpc("finalize_manual_apollo_enrichment", { p_request_id: action.request_id });
    if (error || !data?.status) throw new EddieError("manual_enrichment_recovery_failed", 503);
    return { message: `Saved-result recovery finished: ${data.status}. No provider request, lookup credits or outreach were initiated.`, record: data };
  }
  throw new EddieError("action_not_allowed", 400);
}
