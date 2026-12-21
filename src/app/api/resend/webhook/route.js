import { Webhook } from "svix";
import { isDeepStrictEqual } from "node:util";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export const runtime = "nodejs";

const DELIVERY_STATUS = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

export async function POST(request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return new Response("Resend webhook is not configured", { status: 503 });

  const payload = await request.text();
  const headers = {
    "svix-id": request.headers.get("svix-id"),
    "svix-timestamp": request.headers.get("svix-timestamp"),
    "svix-signature": request.headers.get("svix-signature"),
  };
  /** @type {{type: string, data: {email_id?: string, to?: string | string[], bounce_type?: string, bounce?: {type?: string}}}} */
  let event;
  try {
    event = /** @type {any} */ (new Webhook(secret).verify(payload, headers));
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  const svixId = headers["svix-id"];
  const providerMessageId = event?.data?.email_id || null;
  const recipient = Array.isArray(event?.data?.to) ? event.data.to[0] : event?.data?.to || null;
  const db = getSupabaseAdmin();

  try {
    const { error: logError } = await db.from("resend_webhook_events").insert({
      svix_id: svixId,
      event_type: event.type,
      provider_message_id: providerMessageId,
      recipient,
      raw_payload: event,
    });
    if (logError && logError.code !== "23505") {
      return new Response("Failed to log webhook event", { status: 500 });
    }
    const duplicate = logError?.code === "23505";
    if (duplicate) {
      // A receipt is evidence of arrival, not proof that suppression succeeded.
      // Replay only an exact signed original; never overwrite source evidence.
      const { data: original, error } = await db.from("resend_webhook_events")
        .select("event_type,provider_message_id,recipient,raw_payload")
        .eq("svix_id", svixId).maybeSingle();
      if (error || !original) return new Response("Cannot verify original receipt", { status: 500 });
      if (original.event_type !== event.type || original.provider_message_id !== providerMessageId
        || original.recipient !== recipient || !isDeepStrictEqual(original.raw_payload, event)) {
        return new Response("Receipt identity conflict", { status: 409 });
      }
    }

    const bounceType = event?.data?.bounce_type || event?.data?.bounce?.type;
    const isHardBounce = event.type === "email.bounced" && bounceType !== "Soft" && bounceType !== "Transient";
    const isComplaint = event.type === "email.complained";
    const mustSuppress = isHardBounce || isComplaint;
    if (mustSuppress) {
      if (!recipient) return new Response("Suppression recipient unavailable", { status: 500 });
      // Persist the stop before noncritical message bookkeeping. This upsert
      // is idempotent and never clears an existing block or source receipt.
      const { error } = await db.from("suppression_list").upsert({
        email: recipient,
        reason: isComplaint ? "complaint" : "hard_bounce",
        source: "resend_webhook",
        provider_event_id: providerMessageId,
      }, { onConflict: "email_normalized", ignoreDuplicates: true });
      if (error) return new Response("Suppression persistence failed", { status: 500 });
    }

    const deliveryStatus = DELIVERY_STATUS[event.type];
    if (deliveryStatus && providerMessageId) {
      let update = db.from("messages").update({ status: deliveryStatus })
        .eq("provider", "resend").eq("provider_message_id", providerMessageId);
      // Retrying an older delivery receipt cannot erase a later terminal stop.
      if (deliveryStatus === "delivered") update = update.or("status.is.null,status.not.in.(bounced,complained)");
      if (deliveryStatus === "bounced") update = update.or("status.is.null,status.neq.complained");
      const { error } = await update;
      if (error) return new Response("Message status persistence failed", { status: 500 });
    } else if (!duplicate) {
      await db.from("agent_log").insert({
        agent_name: "resend-webhook", action: "receive_event", outcome: "completed",
        decision: { event_type: event.type, provider_message_id: providerMessageId },
      });
    }

    if (mustSuppress) {
      // Recompute after message status is recorded so this event is counted.
      const { error } = await db.rpc("check_outbound_deliverability");
      if (error) return new Response("Deliverability recovery required", { status: 500 });
    }
    return Response.json(duplicate ? { received: true, duplicate: true } : { received: true });
  } catch {
    // Provider retry must remain possible after a thrown/uncertain DB failure.
    return new Response("Webhook application requires retry", { status: 500 });
  }
}
