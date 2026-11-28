import { authorizeWebhook, functionError, serviceClient } from "../_shared/runtime.ts";

const PROMPT_VERSION = "sequence-followups-v2-data-driven";

function firstName(prospect: Record<string, unknown>) {
  const explicit = String(prospect.first_name || "").trim();
  if (explicit) return explicit;
  return String(prospect.full_name || "there").trim().split(/\s+/)[0] || "there";
}

async function fingerprint(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function render(template: string, prospect: Record<string, unknown>, companyName: string) {
  return template
    .replaceAll("{{first_name}}", firstName(prospect))
    .replaceAll("{{company}}", companyName);
}

export async function handleFollowupDraftRequest(request: Request, dependencies = { authorize: authorizeWebhook, createClient: serviceClient }) {
  const unauthorized = await dependencies.authorize(request, "DRAFT_SEQUENCE_FOLLOWUPS_WEBHOOK_SECRET");
  if (unauthorized) return unauthorized;
  const supabase = dependencies.createClient();

  const { data: config, error: configError } = await supabase
    .from("system_config")
    .select("master_enabled,active_sales_campaign_id,prospecting_postal_address,prospecting_enabled,sequence_followups_enabled,outbound_auto_paused")
    .eq("id", true)
    .single();
  if (configError) return functionError("config_query_failed");
  if (!config.master_enabled) return Response.json({ drafted: 0, reason: "master_kill_switch" });
  if (!config.prospecting_enabled) return Response.json({ drafted: 0, reason: "prospecting_disabled" });
  if (!config.sequence_followups_enabled) return Response.json({ drafted: 0, reason: "sequence_followups_disabled" });
  if (config.outbound_auto_paused) return Response.json({ drafted: 0, reason: "outbound_auto_paused" });

  // Anyone who replied or booked is already excluded here — automation.handle_inbound_message
  // and automation.on_booking_confirmed already flip status away from 'active' on those events.
  const { data: enrollments, error: enrollmentsError } = await supabase
    .from("sequence_enrollments")
    .select("id,sequence_id,current_step,prospect_id,prospects(id,first_name,full_name,email,email_normalized,status,metadata,company_id,companies(name))")
    .eq("status", "active")
    .lte("next_action_at", new Date().toISOString())
    .limit(50);
  if (enrollmentsError) return functionError("sequence_enrollment_query_failed");
  if (!enrollments?.length) return Response.json({ drafted: 0, reason: "no_due_enrollments" });

  let drafted = 0;
  let skipped = 0;

  for (const enrollment of enrollments) {
    const prospectRaw = enrollment.prospects as unknown;
    const prospect = (Array.isArray(prospectRaw) ? prospectRaw[0] : prospectRaw) as Record<string, unknown> | null;
    if (!prospect?.email_normalized) {
      skipped++;
      continue;
    }
    if ((prospect.metadata as Record<string, unknown> | null)?.campaign_id !== config.active_sales_campaign_id) {
      skipped++;
      continue;
    }
    const { data: outstanding, error: outstandingError } = await supabase.from("outreach_drafts").select("id")
      .eq("prospect_id", prospect.id as string).in("status", ["review", "approved", "sending"]).limit(1);
    if (outstandingError) return functionError("outstanding_draft_query_failed");
    if (outstanding?.length) { skipped++; continue; }

    const { data: suppression, error: suppressionError } = await supabase.from("suppression_list").select("id")
      .eq("email_normalized", prospect.email_normalized as string).maybeSingle();
    if (suppressionError) return functionError("suppression_query_failed");
    const { data: replies, error: repliesError } = await supabase.from("messages").select("id")
      .eq("prospect_id", prospect.id as string).eq("direction", "inbound").limit(1);
    if (repliesError) return functionError("reply_history_query_failed");
    if (suppression || replies?.length || ["converted", "suppressed", "not_interested", "disqualified", "replied"].includes(String(prospect.status))) {
      const { error: stopError } = await supabase.from("sequence_enrollments").update({
        status: suppression ? "stopped_suppressed" : "stopped_reply",
        stopped_reason: suppression ? "suppressed" : "reply_or_customer", next_action_at: null,
      }).eq("id", enrollment.id).eq("status", "active");
      if (stopError) return functionError("sequence_stop_failed");
      skipped++;
      continue;
    }

    const nextStep = Number(enrollment.current_step || 1) + 1;
    const { data: step, error: stepError } = await supabase.from("sequence_steps")
      .select("id,step_number,delay_minutes,subject_template,body_template")
      .eq("sequence_id", enrollment.sequence_id)
      .eq("step_number", nextStep)
      .eq("status", "approved")
      .maybeSingle();
    if (stepError) return functionError("sequence_step_query_failed");
    if (!step) {
      const { error } = await supabase.from("agent_log").insert({
        agent_name: "draft-sequence-followups", action: "draft_followup", outcome: "escalated",
        prospect_id: prospect.id, decision: { enrollment_id: enrollment.id, expected_step: nextStep, reason: "approved_step_missing" },
      });
      if (error) return functionError("missing_step_log_failed");
      skipped++; continue;
    }

    const company = Array.isArray(prospect.companies) ? prospect.companies[0] : prospect.companies;
    const companyName = String((company as Record<string, unknown> | null)?.name || "your team").trim();
    const subject = render(step.subject_template, prospect, companyName).slice(0, 120);
    const bodyText = [render(step.body_template, prospect, companyName), "", "Michael", "Teamtastic",
      config.prospecting_postal_address || "", "A promotional message from Teamtastic.",
      "If this isn't relevant, reply no thanks and I won't follow up."].join("\n");
    const draftFingerprint = await fingerprint(`${enrollment.id}|${step.id}|${PROMPT_VERSION}`);

    const { data: draft, error: draftError } = await supabase.from("outreach_drafts").upsert({
      campaign_id: config.active_sales_campaign_id,
      prospect_id: prospect.id,
      sequence_enrollment_id: enrollment.id,
      sequence_step: nextStep,
      subject,
      body_text: bodyText,
      personalization_evidence: [{ signal_type: "sequence_followup", evidence: `Scheduled follow-up from sequence step ${step.id}.` }],
      status: "review",
      model: "deterministic-template",
      prompt_version: PROMPT_VERSION,
      fingerprint: draftFingerprint,
    }, { onConflict: "fingerprint", ignoreDuplicates: true }).select("id").maybeSingle();
    if (draftError) throw draftError;

    // Drafting never changes the delivered step or its timer. Only the atomic
    // email finalizer advances the sequence after a provider receipt is recorded.

    if (draft) drafted++;
    await supabase.from("agent_log").insert({
      agent_name: "draft-sequence-followups", action: "draft_followup", outcome: draft ? "completed" : "skipped",
      prospect_id: prospect.id, decision: { enrollment_id: enrollment.id, step: nextStep, draft_id: draft?.id || null },
    });
  }

  return Response.json({ processed: enrollments.length, drafted, skipped });
}
