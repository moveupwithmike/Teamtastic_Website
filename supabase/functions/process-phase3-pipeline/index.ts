import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { authorizeWebhook, errorText, functionError, serviceClient } from "../_shared/runtime.ts";
import { campaignOutreachCopy, campaignResearchEnabled } from "../_shared/campaign.ts";

const PROMPT_VERSION = "corporate-campaign-v1";

async function fingerprint(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  const unauthorized = await authorizeWebhook(request, "PHASE3_PIPELINE_WEBHOOK_SECRET");
  if (unauthorized) return unauthorized;
  const supabase = serviceClient();
  const { data: config, error: configError } = await supabase.from("system_config").select(
    "master_enabled,active_sales_campaign_id,prospecting_postal_address,prospecting_enabled,outbound_mode,phase3_scoring_enabled,phase3_drafting_enabled,phase3_minimum_score,phase3_max_drafts_per_run",
  ).eq("id", true).single();
  if (configError || !config) return functionError("config_query_failed");

  const { data: run, error: runError } = await supabase.from("source_runs").insert({
    run_type: "outreach_drafting",
    provider: "teamtastic",
    status: "started",
    decision: { prompt_version: PROMPT_VERSION, send_enabled: false },
  }).select("id").single();
  if (runError || !run) return functionError("source_run_creation_failed");

  if (!config.master_enabled || !config.phase3_scoring_enabled || !config.phase3_drafting_enabled) {
    await supabase.from("source_runs").update({
      status: "skipped",
      completed_at: new Date().toISOString(),
      decision: { reason: "phase3_pipeline_disabled", send_enabled: false },
    }).eq("id", run.id);
    return Response.json({ drafted: 0, skipped: true, reason: "phase3_pipeline_disabled" });
  }

  try {
    const { data: campaign, error: campaignError } = await supabase.from("eddie_campaigns").select("id,approved_at,research_status,targeting,candidate_limit")
      .eq("id", config.active_sales_campaign_id).maybeSingle();
    if (campaignError) throw campaignError;
    if (!campaignResearchEnabled(config, campaign)) throw new Error("campaign_research_disabled");
    const { data: scoringCandidates, error: scoringError } = await supabase.from("prospects")
      .select("id").eq("metadata->>campaign_id", campaign!.id)
      .not("email_normalized", "is", null)
      .not("company_id", "is", null)
      .not("status", "in", "(suppressed,not_interested,converted,disqualified)")
      .limit(100);
    if (scoringError) throw scoringError;

    let scored = 0;
    for (const candidate of scoringCandidates || []) {
      const { data: result, error: scoreError } = await supabase.rpc("score_prospect", {
        p_prospect_id: candidate.id,
      });
      if (scoreError) throw scoreError;
      if (result?.scored) scored++;
    }

    const minimumScore = Number(config.phase3_minimum_score ?? 65);
    const draftLimit = Math.max(0, Math.min(Number(config.phase3_max_drafts_per_run ?? 10), 100));
    const { data: candidates, error: candidateError } = await supabase.from("prospects").select(
      "id,first_name,full_name,email,email_normalized,job_title,score,status,company_id,companies(id,name,industry,signals(id,signal_type,evidence,strength,observed_at,expires_at))",
    )
      .eq("metadata->>campaign_id", campaign!.id)
      .gte("score", minimumScore)
      .not("email_normalized", "is", null)
      .not("company_id", "is", null)
      .not("status", "in", "(suppressed,not_interested,converted,disqualified)")
      .order("score", { ascending: false })
      .limit(draftLimit * 3);
    if (candidateError) throw candidateError;

    let drafted = 0;
    let suppressed = 0;
    let missingSignal = 0;
    for (const prospect of candidates || []) {
      if (drafted >= draftLimit) break;
      const { data: suppression, error: suppressionError } = await supabase.from("suppression_list").select("id")
        .eq("email_normalized", prospect.email_normalized).maybeSingle();
      if (suppressionError) throw suppressionError;
      if (suppression) {
        suppressed++;
        continue;
      }

      const company = Array.isArray(prospect.companies) ? prospect.companies[0] : prospect.companies;
      if (!company) {
        missingSignal++;
        continue;
      }
      const signals = (company?.signals || [])
        .filter((signal: Record<string, unknown>) => !signal.expires_at || new Date(String(signal.expires_at)) > new Date())
        .sort((a: Record<string, unknown>, b: Record<string, unknown>) => Number(b.strength) - Number(a.strength));
      const signal = signals[0];
      const evidence = signal ? String(signal.evidence || "").replace(/\s+/g, " ").trim().slice(0, 240) : null;
      const companyName = String(company.name || "your team").trim();

      const pending = await supabase.from("outreach_drafts").select("id").eq("prospect_id", prospect.id)
        .eq("campaign_id", campaign!.id).in("status", ["review", "approved", "sending", "sent"]).limit(1).maybeSingle();
      if (pending.error) throw pending.error;
      if (pending.data) continue;
      const { subject, bodyText } = campaignOutreachCopy(prospect, companyName, config.prospecting_postal_address);
      const draftFingerprint = signal && evidence
        ? await fingerprint(`${prospect.id}|${signal.id}|${PROMPT_VERSION}`)
        : await fingerprint(`${prospect.id}|generic|${PROMPT_VERSION}`);

      const { data: draft, error: draftError } = await supabase.from("outreach_drafts").upsert({
        prospect_id: prospect.id,
        campaign_id: campaign!.id,
        signal_id: signal && evidence ? signal.id : null,
        source_run_id: run.id,
        subject,
        body_text: bodyText,
        personalization_evidence: signal && evidence
          ? [{ signal_type: signal.signal_type, evidence, observed_at: signal.observed_at }]
          : [{ signal_type: "generic", evidence: "No active company signal — used a generic, honest opener." }],
        status: "review",
        approved_at: null,
        approved_by: null,
        model: "deterministic-template",
        prompt_version: PROMPT_VERSION,
        fingerprint: draftFingerprint,
      }, { onConflict: "fingerprint", ignoreDuplicates: true }).select("id").maybeSingle();
      if (draftError) throw draftError;
      if (draft) drafted++;
    }

    const { data: completedRun, error: completionError } = await supabase.from("source_runs").update({
      status: "completed",
      records_scanned: scoringCandidates?.length || 0,
      records_created: drafted,
      completed_at: new Date().toISOString(),
      decision: {
        scored,
        drafted,
        suppressed,
        missing_signal: missingSignal,
        minimum_score: minimumScore,
        prompt_version: PROMPT_VERSION,
        prospecting_enabled: config.prospecting_enabled,
        send_enabled: false,
        outbound_mode: config.outbound_mode,
      },
    }).eq("id", run.id).select("id").single();
    if (completionError || !completedRun) throw new Error(completionError?.message || "Drafting completion was not saved");
    await supabase.from("agent_log").insert({
      agent_name: "phase3-draft-pipeline",
      action: "score_and_draft",
      outcome: "completed",
      decision: {
        scored,
        drafted,
        suppressed,
        missing_signal: missingSignal,
        send_enabled: false,
        outbound_mode: config.outbound_mode,
      },
    });
    return Response.json({
      scored,
      drafted,
      suppressed,
      missing_signal: missingSignal,
      send_enabled: false,
      outbound_mode: config.outbound_mode,
    });
  } catch (error) {
    const failure = errorText(error).slice(0, 1000);
    await supabase.from("source_runs").update({
      status: "failed",
      error: failure,
      completed_at: new Date().toISOString(),
    }).eq("id", run.id);
    await supabase.from("agent_log").insert({
      agent_name: "phase3-draft-pipeline",
      action: "score_and_draft",
      outcome: "failed",
      error: failure,
      decision: { send_enabled: false },
    });
    return new Response("Phase 3 pipeline failed", { status: 500 });
  }
});
