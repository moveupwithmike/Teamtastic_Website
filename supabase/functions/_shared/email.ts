import { HandoffDeniedError, type HandoffSessionFactory } from "./marketing-handoff.ts";

export type ResendMessage = {
  from?: string | null;
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  reply_to?: string | null;
};

export type EmailSendResult = {
  sent: boolean;
  reserved: boolean;
  providerMessageId: string | null;
  reason: string | null;
  status: number | null;
  // Only an explicit, successful denial proves that this call never reached transport.
  // Missing/failed handoff evidence remains uncertain, even if fetch was not observed.
  handoffDenied?: boolean;
};

export type EmailSendOptions = ResendMessage & {
  messageType: string;
  recipient: string;
  idempotencyKey: string;
  apiKey?: string | null;
  timeoutMs?: number;
  fetcher?: typeof fetch;
  beforeProvider?: (message: ResendMessage) => Promise<{ allowed: boolean; reason?: string }>;
  handoffSessionFactory?: HandoffSessionFactory;
  withProviderHandoff?: (message: ResendMessage, invoke: (signal: AbortSignal) => Promise<Response>) => Promise<Response>;
};

type RpcError = { message?: string } | null;
type RpcResponse = { data: unknown; error: RpcError };
type EmailRpcClient = {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<RpcResponse>;
};

const RESEND_URL = "https://api.resend.com/emails";

export async function sendViaResend(
  supabase: EmailRpcClient,
  options: EmailSendOptions,
): Promise<EmailSendResult> {
  if (!options.idempotencyKey.trim()) {
    return { sent: false, reserved: false, providerMessageId: null, reason: "idempotency_key_required", status: null };
  }

  const { data: reservationData, error: reservationError } = await supabase.rpc("reserve_email_send", {
    p_message_type: options.messageType,
    p_recipient: options.recipient,
  });
  const reservation = reservationData as { allowed?: boolean; reason?: string } | null;
  if (reservationError || reservation?.allowed !== true) {
    return {
      sent: false,
      reserved: false,
      providerMessageId: null,
      reason: reservationError?.message || reservation?.reason || "reservation_failed",
      status: null,
    };
  }

  const apiKey = options.apiKey || Deno.env.get("RESEND_API_KEY");
  let providerMessageId: string | null = null;
  let reason: string | null = null;
  let status: number | null = null;
  let sent = false;
  let handoffDenied = false;

  if (!apiKey) {
    reason = "RESEND_API_KEY is not configured";
  } else if (!options.from) {
    reason = "Email sender is not configured";
  } else {
    const message: ResendMessage = {
      from: options.from,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      reply_to: options.reply_to,
    };

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": options.idempotencyKey,
    };

    try {
      if (options.messageType === "prospecting" && (!options.beforeProvider || !options.withProviderHandoff)) {
        handoffDenied = true;
        throw new Error("marketing_handoff_guard_required");
      }
      if (options.beforeProvider) {
        const decision = await options.beforeProvider(message);
        if (decision.allowed !== true) {
          handoffDenied = true;
          throw new Error(decision.reason || "marketing_handoff_denied");
        }
      }
      const invoke = (handoffSignal?: AbortSignal) => (options.fetcher || fetch)(RESEND_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...message, to: Array.isArray(message.to) ? message.to : [message.to] }),
        signal: handoffSignal ? AbortSignal.any([handoffSignal, AbortSignal.timeout(options.timeoutMs ?? 15_000)]) : AbortSignal.timeout(options.timeoutMs ?? 15_000),
      });
      const response = options.withProviderHandoff ? await options.withProviderHandoff(message, invoke) : await invoke();
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      providerMessageId = typeof payload.id === "string" ? payload.id : null;
      status = response.status;
      sent = response.ok && Boolean(providerMessageId);
      reason = sent ? null : String(payload.message || payload.error || `Resend returned ${response.status}`).slice(0, 1000);
    } catch (error) {
      if (error instanceof HandoffDeniedError) handoffDenied = true;
      reason = String(error).slice(0, 1000);
    }
  }

  const { error: recordError } = await supabase.rpc("record_email_send_result", {
    p_message_type: options.messageType,
    p_sent: sent,
  });
  if (recordError) reason = reason || `record_email_send_result: ${recordError.message || "failed"}`;

  return { sent, reserved: true, providerMessageId, reason, status, ...(handoffDenied ? { handoffDenied: true } : {}) };
}
