import { authorizeWebhook, functionError, serviceClient } from "../_shared/runtime.ts";
import { deliverMarketingEmail, recoverMarketingHistory } from "../_shared/marketing-delivery.ts";
import { emailDomain, withinSendingWindow } from "../_shared/outreach.ts";
import type { HandoffSessionFactory } from "../_shared/marketing-handoff.ts";

const DOMAIN_COOLDOWN_DAYS = 14;

type OutreachDependencies = { authorize: typeof authorizeWebhook; createClient: typeof serviceClient; handoffSessionFactory?: HandoffSessionFactory };
export async function handleOutreachRequest(request: Request, dependencies: OutreachDependencies = { authorize: authorizeWebhook, createClient: serviceClient }) {
  const unauthorized = await dependencies.authorize(request, "SEND_APPROVED_OUTREACH_WEBHOOK_SECRET");
  if (unauthorized) return unauthorized;
  const supabase = dependencies.createClient();
  const recovery = await recoverMarketingHistory(supabase, "prospecting");
  if (recovery.errors) return functionError("marketing_history_recovery_failed");

  const { data: config, error: configError } = await supabase
    .from("system_config")
    .select("master_enabled,prospecting_enabled,outbound_mode,outbound_auto_paused,prospecting_from_email,sequence_followups_enabled")
    .eq("id", true)
    .single();
  if (configError) return functionError("config_query_failed");
  if (!config.master_enabled) return Response.json({ sent: 0, reason: "master_kill_switch" });
  if (config.outbound_mode === "off") return Response.json({ sent: 0, reason: "outbound_mode_off" });
  if (!config.prospecting_enabled) return Response.json({ sent: 0, reason: "prospecting_disabled" });
  if (config.outbound_auto_paused) return Response.json({ sent: 0, reason: "outbound_auto_paused" });
  if (!config.prospecting_from_email) return Response.json({ sent: 0, reason: "from_address_not_configured" });
  // This release provides only a local QA adapter. Never silently use the old
  // RPC-then-HTTP path when a dedicated transaction adapter is unavailable.
  if (!dependencies.handoffSessionFactory) return functionError("handoff_coordinator_not_configured");
  if (!withinSendingWindow()) return Response.json({ sent: 0, reason: "outside_sending_window" });

  const { data: drafts, error: draftsError } = await supabase.rpc("claim_campaign_outreach");
  if (draftsError) return functionError("approved_draft_query_failed");
  if (!drafts?.length) return Response.json({ sent: 0, reason: "no_approved_drafts" });

  // Defense-in-depth classification gate: only drafts whose prospect is
  // explicitly production-classified may ever reach the provider. Retired
  // drafts can never be approved again (terminal trigger), and research_seed
  // / test_qa / certification / unresolved prospects fail closed here even if
  // a stale approval row exists.
  const prospectIds = [...new Set(drafts.map((d: Record<string, unknown>) => d.prospect_id as string))];
  const { data: classifications, error: classificationError } = await supabase
    .from("production_record_classification_status")
    .select("record_id,classification")
    .eq("record_type", "prospect")
    .in("record_id", prospectIds);
  if (classificationError) {
    await supabase.from("outreach_drafts").update({ status: "approved" })
      .in("id", drafts.map((d: { id: string }) => d.id)).eq("status", "sending");
    return functionError("classification_query_failed");
  }
  const classificationByProspect = new Map(
    (classifications || []).map((c) => [c.record_id as string, c.classification as string]),
  );

  let sent = 0;
  let errors = 0;

  const domainCooldownSince = new Date(Date.now() - DOMAIN_COOLDOWN_DAYS * 86400_000).toISOString();

  for (const draft of drafts) {
    const prospectRaw = draft.prospects as unknown;
    const prospect = (Array.isArray(prospectRaw) ? prospectRaw[0] : prospectRaw) as Record<string, unknown> | null;

    // Fail closed on non-production prospect classification.
    const classification = classificationByProspect.get(draft.prospect_id as string);
    if (classification !== "production") {
      await supabase.from("outreach_drafts").update({ status: "review", approved_at: null, approved_by: null })
        .eq("id", draft.id).eq("status", "sending");
      await supabase.from("agent_log").insert({
        agent_name: "send-approved-outreach", action: "send_outreach", outcome: "blocked",
        prospect_id: draft.prospect_id, decision: { draft_id: draft.id, reason: `prospect_classification_${classification}` },
      });
      continue;
    }

    if (!prospect?.email_normalized) {
      await supabase.from("outreach_drafts").update({ status: "review", approved_at: null, approved_by: null })
        .eq("id", draft.id).eq("status", "sending");
      await supabase.from("agent_log").insert({
        agent_name: "send-approved-outreach", action: "send_outreach", outcome: "skipped",
        prospect_id: draft.prospect_id, decision: { draft_id: draft.id, reason: "missing_email" },
      });
      continue;
    }

    // Domain cooldown: don't land two cold emails at the same company within the window.
    let sameDomainProspectIds: string[] = [];
    if (prospect.company_id) {
      const { data: siblings, error } = await supabase.from("prospects").select("id")
        .eq("company_id", prospect.company_id as string).neq("id", prospect.id as string);
      if (error) throw error;
      sameDomainProspectIds = (siblings || []).map((p) => p.id);
    } else {
      const domain = emailDomain(prospect.email_normalized as string);
      if (domain) {
        const { data: siblings, error } = await supabase.from("prospects").select("id")
          .is("company_id", null).ilike("email_normalized", `%@${domain}`).neq("id", prospect.id as string);
        if (error) throw error;
        sameDomainProspectIds = (siblings || []).map((p) => p.id);
      }
    }
    if (sameDomainProspectIds.length) {
      const { data: recent, error } = await supabase.from("messages").select("id")
        .eq("direction", "outbound").eq("message_type", "prospecting")
        .in("prospect_id", sameDomainProspectIds).gte("created_at", domainCooldownSince).limit(1);
      if (error) throw error;
      if (recent?.length) {
        await supabase.from("outreach_drafts").update({ status: "approved" }).eq("id", draft.id).eq("status", "sending");
        await supabase.from("agent_log").insert({
          agent_name: "send-approved-outreach", action: "send_outreach", outcome: "skipped",
          prospect_id: prospect.id, decision: { draft_id: draft.id, reason: "domain_cooldown" },
        });
        continue;
      }
    }

    const result = await deliverMarketingEmail(supabase, draft.id, null, {
      messageType: "prospecting",
      recipient: prospect.email as string,
      idempotencyKey: `approved-outreach/${draft.id}`,
      from: config.prospecting_from_email,
      to: prospect.email as string,
      reply_to: String(config.prospecting_from_email).match(/<([^>]+)>/)?.[1] || config.prospecting_from_email,
      subject: draft.subject,
      text: draft.body_text,
      handoffSessionFactory: dependencies.handoffSessionFactory,
    });
    if (result.recorded) sent++;
    else if (!result.blocked) errors++;
  }

  return Response.json({ processed: drafts.length, sent, recovered: recovery.recovered, errors }, { status: errors ? 500 : 200 });
}
