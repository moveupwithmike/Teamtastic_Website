import { authorizeWebhook, serviceClient, errorText } from "../_shared/runtime.ts";
import { sendViaResend } from "../_shared/email.ts";
import { provenanceBlocksDelivery } from "../_shared/lead-notifications.ts";

const escapeHtml = (value: unknown) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

type Dependencies = {
  authorize: typeof authorizeWebhook;
  createClient: typeof serviceClient;
  sendEmail: typeof sendViaResend;
};
const defaults: Dependencies = { authorize: authorizeWebhook, createClient: serviceClient, sendEmail: sendViaResend };

// Supabase returns database errors as values; awaiting alone does not throw.
function checked<T>(result: { data: T; error: unknown }, operation: string): T {
  if (result.error) throw new Error(`${operation}: ${errorText(result.error)}`);
  return result.data;
}

function customerEmail(lead: Record<string, unknown>) {
  const name = escapeHtml(lead.name);
  const source = String(lead.lead_source ?? "");

  if (lead.package_interest === "starter-game-show") {
    const eventDate = new Date(`${lead.preferred_event_date}T00:00:00Z`);
    const requestedDate = Number.isNaN(eventDate.getTime())
      ? "To be confirmed"
      : new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(eventDate);
    const players = escapeHtml(lead.team_size || "To be confirmed");
    return {
      subject: "We received your Teamtastic Game Show date request",
      html: `<h1>We received your Game Show date request</h1>
        <p>Thanks, ${name}!</p>
        <dl>
          <dt><strong>Requested date</strong></dt><dd>${requestedDate}</dd>
          <dt><strong>Number of players</strong></dt><dd>${players}</dd>
        </dl>
        <p>Michael will follow up within one business day to confirm availability and share booking details.</p>`,
    };
  }

  if (source === "playable_demo") {
    return {
      subject: "Your Teamtastic free-game link",
      html: `<h1>Nice game, ${name}!</h1><p>Thanks for trying Teamtastic. Here is the same free-game link shown on the website.</p><p><a href="https://teamtastic.games">Launch a free game lobby</a> whenever your team is ready.</p>`,
    };
  }
  if (source === "michael_family_concierge") {
    return {
      subject: "We received your family game-night details",
      html: `<h1>Thanks, ${name}!</h1><p>Michael received your family event details and will follow up with personalized ideas within one business day.</p>`,
    };
  }
  if (source === "family_trivia_starter") {
    return {
      subject: "Your Teamtastic family trivia starter is ready",
      html: `<h1>Your starter is ready, ${name}!</h1><p>Thanks for creating a Family Trivia Starter. Your complete set appeared on the results screen and can be printed or saved from there.</p><p>If you would rather play than host, Michael can turn your ideas into a complete live Teamtastic family game show.</p><p><a href="https://teamtastic.events/virtual-family-game-night">Explore hosted family game nights</a></p>`,
    };
  }
  if (source === "michael_event_concierge") {
    return {
      subject: "We received your Teamtastic event brief",
      html: `<h1>Thanks, ${name}!</h1><p>Michael received your event brief and will follow up with recommendations within one business day.</p>`,
    };
  }
  if (["holiday_party_money_page", "year_end_celebration_page", "large_holiday_event_page"].includes(source)) {
    return {
      subject: "We received your Teamtastic holiday event request",
      html: `<h1>Your holiday event request is in, ${name}!</h1><p>Michael will review your dates, time zone, team size, and format preferences and follow up with availability and the best-fit experience.</p><p>If you are ready to reserve a date, you can return to Teamtastic and place the $200 date-hold deposit.</p>`,
    };
  }
  return {
    subject: "Your Teamtastic recommendation is ready",
    html: `<h1>Thanks, ${name}!</h1><p>We received your Teamtastic event details and saved your recommendation.</p><p>Return to Teamtastic to reserve a hosted event or launch a free game.</p>`,
  };
}

export async function handleLeadNotification(request: Request, dependencies: Dependencies = defaults) {
  const unauthorized = await dependencies.authorize(request, "LEAD_NOTIFICATION_WEBHOOK_SECRET");
  if (unauthorized) return unauthorized;
  let leadId: string;
  try {
    const body = await request.json();
    leadId = body?.lead_id;
    if (typeof leadId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(leadId)) {
      return Response.json({ error: "invalid_lead_id" }, { status: 400 });
    }
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const supabase = dependencies.createClient();
  let prospectId: string | null = null;
  try {
    const lead = checked(await supabase.from("leads").select("*").eq("id", leadId).maybeSingle(), "read lead");
    if (!lead) return Response.json({ error: "lead_not_found" }, { status: 404 });
    prospectId = checked(await supabase.rpc("sync_inbound_lead", { p_lead_id: leadId }), "sync CRM") as string;
    if (!prospectId) throw new Error("CRM sync returned no prospect");

    // Check the actual synced prospect, including first-time inquiries. A
    // classification lookup failure blocks sending instead of implying consent.
    let classificationBlocked = lead.context?.synthetic_test === true;
    for (const [recordType, recordId] of [["lead", leadId], ["prospect", prospectId]]) {
      const status = checked(await supabase.from("production_record_classification_status")
        .select("classification").eq("record_type", recordType).eq("record_id", recordId).maybeSingle(), "read provenance");
      if (!status || provenanceBlocksDelivery(status.classification)) classificationBlocked = true;
    }
    if (classificationBlocked) {
      // Never erase evidence of an email already sent before reclassification.
      checked(await supabase.from("notification_deliveries").update({
        status: "test_suppressed", last_error: null, updated_at: new Date().toISOString(),
      }).eq("lead_id", leadId).in("status", ["pending", "failed"]), "suppress test notifications");
      return Response.json({ success: true, external_send: false, classification_blocked: true });
    }
    const hostLanguage = lead.context?.host_language === "es" ? "Spanish" : lead.context?.host_language === "en" ? "English" : null;
    const summary = [
      `Source: ${lead.lead_source}`,
      `Audience: ${lead.audience_type || "corporate"}`,
      `Name: ${lead.name}`,
      `Email: ${lead.email}`,
      `Company: ${lead.company || "Not provided"}`,
      `Family / group name: ${lead.group_name || "Not provided"}`,
      `Team size: ${lead.team_size || "Not provided"}`,
      `Vibe: ${lead.vibe || "Not provided"}`,
      `Occasion: ${lead.occasion || "Not provided"}`,
      `Recommendation: ${lead.recommendation_key || "Not provided"}`,
      `Preferred date: ${lead.preferred_event_date || "Not provided"}`,
      `Alternate date: ${lead.alternate_event_date || "Not provided"}`,
      `Time zone: ${lead.event_timezone || "Not provided"}`,
      `Preferred time: ${lead.preferred_time || "Not provided"}`,
      ...(hostLanguage ? [`Preferred host language: ${hostLanguage}`] : []),
      `Budget: ${lead.budget_range || "Not provided"}`,
      `Package: ${lead.package_interest || "Not provided"}`,
      `Decision timeline: ${lead.decision_timeline || "Not provided"}`,
      `Phone: ${lead.phone || "Not provided"}`,
      `Landing page: ${lead.landing_page || "Unknown"}`,
    ].join("\n");
    const confirmation = customerEmail(lead);

    const notifications = [
      { type: "customer_confirmation", messageType: "inbound_confirmation", to: lead.email, ...confirmation },
      { type: "internal_email", messageType: "internal_notification", to: Deno.env.get("INTERNAL_NOTIFICATION_EMAIL"),
        subject: `New Teamtastic lead: ${lead.name}`, html: `<h1>New Teamtastic lead</h1><pre>${escapeHtml(summary)}</pre>` },
    ];
    const outcomes: Record<string, string> = {};
    for (const notification of notifications) {
      const existing = checked(await supabase.from("notification_deliveries").select("id,status,attempts")
        .eq("lead_id", leadId).eq("notification_type", notification.type).maybeSingle(), "read delivery");
      if (!existing) throw new Error("Notification outbox row is missing");
      if (!["pending", "failed"].includes(existing.status) || existing.attempts >= 5) {
        outcomes[notification.type] = existing.status;
        continue;
      }
      if (!notification.to) throw new Error(`Recipient missing for ${notification.type}`);
      // Compare-and-set claim: only one webhook/cron invocation can send this
      // row. A worker crash leaves 'sending' visible for operator reconciliation.
      const claim = checked(await supabase.from("notification_deliveries").update({
        status: "sending", attempts: existing.attempts + 1, updated_at: new Date().toISOString(),
      }).eq("id", existing.id).eq("status", existing.status).eq("attempts", existing.attempts).select("id").maybeSingle(), "claim delivery");
      if (!claim) { outcomes[notification.type] = "already_claimed"; continue; }
      const result = await dependencies.sendEmail(supabase, {
        messageType: notification.messageType, recipient: notification.to,
        idempotencyKey: `lead-notification/${leadId}/${notification.type}`,
        from: Deno.env.get("RESEND_FROM_EMAIL"), to: notification.to,
        subject: notification.subject, html: notification.html,
      });
      const status = !result.reserved ? "pending" : result.sent ? "sent" : "failed";
      checked(await supabase.from("notification_deliveries").update({
        status, provider_message_id: result.providerMessageId,
        attempts: existing.attempts + (result.reserved ? 1 : 0),
        last_error: result.reason, updated_at: new Date().toISOString(),
      }).eq("id", existing.id).eq("status", "sending"), "record delivery result");
      outcomes[notification.type] = result.reserved ? status : `blocked: ${result.reason}`;
      if (result.reserved) {
        checked(await supabase.from("messages").insert({
          prospect_id: prospectId, direction: "outbound", message_type: notification.messageType,
          provider: "resend", provider_message_id: result.providerMessageId,
          from_address: Deno.env.get("RESEND_FROM_EMAIL") || "", to_addresses: [notification.to],
          subject: notification.subject, body_html: notification.html, status: result.sent ? "sent" : "failed",
          sent_at: result.sent ? new Date().toISOString() : null,
        }), "record message");
      }
    }
    const failed = Object.values(outcomes).includes("failed");
    return Response.json({ success: !failed, notifications: outcomes }, { status: failed ? 503 : 200 });
  } catch (error) {
    await supabase.from("agent_log").insert({
      agent_name: "inbound-speed-to-lead", action: "process_lead_notification", outcome: "failed",
      prospect_id: prospectId, error: errorText(error).slice(0, 1000), decision: { lead_id: leadId },
    });
    return Response.json({ error: "lead_notification_failed" }, { status: 503 });
  }
}
