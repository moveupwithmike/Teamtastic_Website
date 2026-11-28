import { sendViaResend } from "../_shared/email.ts";
import { authorizeServiceRole, serviceClient } from "../_shared/runtime.ts";

type Dependencies = {
  authorizeServiceRole: typeof authorizeServiceRole;
  env: (name: string) => string | undefined;
  fetch: typeof fetch;
  serviceClient: typeof serviceClient;
  sendViaResend: typeof sendViaResend;
};

// Fixed owner-only round trip. Provider credentials never leave the function.
// This deliberately uses the internal certification allowance while all sales
// switches remain off, and never creates a prospect, inquiry or sequence.
async function ownerInboxCheck(dependencies: Dependencies, certificationId: string, verifyReply: boolean) {
  const db = dependencies.serviceClient();
  const { data: certificate, error: certificateError } = await db.from("final_production_certifications")
    .select("id,status,started_at").eq("id", certificationId).in("status", ["running", "ready_for_signoff"]).maybeSingle();
  if (certificateError || !certificate) return Response.json({ reason: "certification_not_active" }, { status: 409 });
  const { data: config, error: configError } = await db.from("system_config")
    .select("prospecting_from_email").eq("id", true).single();
  if (configError || address(config?.prospecting_from_email || "").toLowerCase() !== "michael@tryteamtastic.com") {
    return Response.json({ reason: "reviewed_sender_required" }, { status: 409 });
  }
  const executionId = `owner-inbox/${certificationId}/v1`;
  if (verifyReply) {
    const tokenResponse = await dependencies.fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: dependencies.env("GMAIL_CLIENT_ID") || "", client_secret: dependencies.env("GMAIL_CLIENT_SECRET") || "",
        refresh_token: dependencies.env("GMAIL_REFRESH_TOKEN") || "", grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(10_000),
    });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.access_token) return Response.json({ reason: "mailbox_authentication_failed" }, { status: 503 });
    const headers = { Authorization: `Bearer ${token.access_token}` };
    const profileResponse = await dependencies.fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers });
    const profile = await profileResponse.json();
    if (!profileResponse.ok || profile.emailAddress?.toLowerCase() !== "michael@tryteamtastic.com") {
      return Response.json({ reason: "mailbox_identity_mismatch" }, { status: 409 });
    }
    const q = `after:${Math.floor(new Date(certificate.started_at).getTime() / 1000)} from:accendollc@gmail.com to:michael@tryteamtastic.com subject:"Teamtastic launch test" -in:spam -in:trash`;
    const listResponse = await dependencies.fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=${encodeURIComponent(q)}`, { headers });
    const list = await listResponse.json();
    if (!listResponse.ok) return Response.json({ reason: "mailbox_query_failed" }, { status: 503 });
    let replyId: string | null = null;
    for (const item of list.messages || []) {
      const response = await dependencies.fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=full`, { headers });
      const message = await response.json();
      if (response.ok && /^Launch test received\b/i.test(String(message.snippet || "").trim())) { replyId = item.id; break; }
    }
    const { error } = await db.from("agent_log").insert({ agent_name: "email-certification", action: "owner_reply_check",
      outcome: replyId ? "completed" : "skipped", decision: { certification_id: certificationId, execution_id: executionId,
        mailbox: profile.emailAddress, reply_received: Boolean(replyId), gmail_message_id: replyId, external_messages: 0 } });
    if (error) return Response.json({ reason: "reply_evidence_failed" }, { status: 500 });
    return Response.json({ reply_received: Boolean(replyId), mailbox: profile.emailAddress, gmail_message_id: replyId });
  }
  const key = dependencies.env("RESEND_API_KEY");
  if (!key) return Response.json({ reason: "provider_not_configured" }, { status: 503 });
  const domainResponse = await dependencies.fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${key}` } });
  const domains = await domainResponse.json();
  if (!domainResponse.ok || !domains.data?.some((d: { name: string; status: string }) => d.name === "tryteamtastic.com" && d.status === "verified")) {
    return Response.json({ reason: "production_sender_domain_unverified" }, { status: 409 });
  }
  const result = await dependencies.sendViaResend(db, {
    messageType: "internal_notification", recipient: "accendollc@gmail.com", to: "accendollc@gmail.com",
    from: config.prospecting_from_email, reply_to: "michael@tryteamtastic.com", subject: "Teamtastic launch test",
    text: `Internal launch verification only. No customer outreach is enabled.\nPlease reply to confirm receipt.\nCertification: ${certificationId}`,
    idempotencyKey: executionId, apiKey: key,
  });
  const { error } = await db.from("agent_log").insert({ agent_name: "email-certification", action: "owner_inbox_test",
    outcome: result.sent ? "completed" : "failed", decision: { certification_id: certificationId, execution_id: executionId,
      provider_message_id: result.providerMessageId, sender: "michael@tryteamtastic.com", recipient: "accendollc@gmail.com", sent: result.sent,
      owner_authority: "Explicit chat approval on 2026-11-21", customer_outreach_enabled: false } });
  return Response.json({ sent: result.sent, providerMessageId: result.providerMessageId,
    reason: error ? "acceptance_evidence_failed" : result.reason }, { status: result.sent && !error ? 200 : 502 });
}

function address(value: string) {
  return value.match(/<([^>]+)>/)?.[1] || value;
}

export function createEmailCertificationHandler(
  overrides: Partial<Dependencies> = {},
) {
  const dependencies: Dependencies = {
    authorizeServiceRole,
    env: (name) => Deno.env.get(name),
    fetch,
    serviceClient,
    sendViaResend,
    ...overrides,
  };

  return async (request: Request) => {
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }
    if (!(await dependencies.authorizeServiceRole(request))) {
      return new Response("Service role required", { status: 403 });
    }

    const { certificationId, executionId, operation } = await request.json();
    if (
      !/^[0-9a-f-]{36}$/i.test(certificationId || "") ||
      (!operation && !String(executionId || "").trim())
    ) {
      return Response.json({
        sent: false,
        reason: "invalid_certification_request",
      }, { status: 400 });
    }

    if (operation === "owner_inbox_send" || operation === "owner_reply_check") {
      return await ownerInboxCheck(dependencies, certificationId, operation === "owner_reply_check");
    }
    if (operation) return Response.json({ reason: "invalid_operation" }, { status: 400 });

    const recipient = dependencies.env("INTERNAL_NOTIFICATION_EMAIL")?.trim();
    const from = dependencies.env("RESEND_FROM_EMAIL")?.trim();
    const apiKey = dependencies.env("RESEND_API_KEY");
    if (!recipient || !from || !apiKey) {
      return Response.json({
        sent: false,
        reason: "certification_email_configuration_missing",
      }, { status: 503 });
    }
    const recipientDomain = recipient.split("@")[1]?.toLowerCase();
    if (
      !["tryteamtastic.com", "teamtastic.com", "teamtastic.events"].includes(
        recipientDomain,
      )
    ) {
      return Response.json({
        sent: false,
        reason: "controlled_recipient_required",
      }, { status: 409 });
    }

    const senderDomain = address(from).split("@")[1]?.toLowerCase();
    const domainResponse = await dependencies.fetch(
      "https://api.resend.com/domains",
      {
        headers: { Authorization: ["Bearer", apiKey].join(" ") },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const domainPayload = await domainResponse.json().catch(() => ({}));
    const domain = Array.isArray(domainPayload?.data)
      ? domainPayload.data.find((item: Record<string, unknown>) =>
        item.name === senderDomain
      )
      : null;
    if (!domainResponse.ok || !domain || domain.status !== "verified") {
      return Response.json({
        sent: false,
        reason: "production_sender_domain_unverified",
        senderDomain,
        providerStatus: domain?.status || null,
      }, { status: 409 });
    }

    const supabase = dependencies.serviceClient();
    const { data: certification } = await supabase.from(
      "final_production_certifications",
    )
      .select("id,status").eq("id", certificationId).in("status", [
        "running",
        "ready_for_signoff",
      ]).maybeSingle();
    if (!certification) {
      return Response.json(
        { sent: false, reason: "certification_not_active" },
        { status: 409 },
      );
    }

    const result = await dependencies.sendViaResend(supabase, {
      messageType: "internal_notification",
      recipient,
      to: recipient,
      from,
      subject: `Teamtastic production certification ${
        certificationId.slice(0, 8)
      }`,
      text:
        `Controlled production certification message.\nCertification: ${certificationId}\nExecution: ${executionId}`,
      idempotencyKey: executionId,
    });
    if (!result.sent || !result.providerMessageId) {
      return Response.json({
        ...result,
        senderDomain,
        providerStatus: domain.status,
      }, { status: 502 });
    }

    const { error } = await supabase.rpc("record_email_delivery_evidence", {
      p_provider_message_id: result.providerMessageId,
      p_evidence_stage: "api_accepted",
      p_evidence_source: "resend_api",
      p_source_event_id: executionId,
      p_evidence_reference: `resend://message/${result.providerMessageId}`,
      p_recorded_by: "edge:run-email-certification",
      p_metadata: {
        certification_id: certificationId,
        execution_id: executionId,
        sender_identity: from,
        sender_domain: senderDomain,
        recipient_classification: "teamtastic_owned_test_mailbox",
        provider_acceptance_result: "accepted",
        provider_http_status: result.status,
      },
    });
    if (error) {
      return Response.json(
        { sent: true, reason: "acceptance_evidence_failed" },
        { status: 500 },
      );
    }

    return Response.json({
      sent: true,
      providerMessageId: result.providerMessageId,
      senderDomain,
      providerDomainId: domain.id,
      providerStatus: domain.status,
      providerRegion: domain.region || null,
      executionId,
    });
  };
}

if (import.meta.main) Deno.serve(createEmailCertificationHandler());

