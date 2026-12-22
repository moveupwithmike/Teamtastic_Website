import type { ResendMessage } from "./email.ts";

// A real adapter must own ONE dedicated database connection for this whole scope.
// Transaction-pooling RPCs, expiring leases, and boolean "lock held" flags do not
// implement this interface. No hosted adapter/configuration is enabled here.
export type HandoffSession = {
  signal: AbortSignal;
  begin(): Promise<void>;
  authorize(attemptId: string, token: string, message: ResendMessage): Promise<{ allowed: boolean; no_handoff?: boolean; reason?: string }>;
  verifyIdentity(): Promise<boolean>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): Promise<void>;
};
export type HandoffSessionFactory = () => Promise<HandoffSession>;
export class HandoffDeniedError extends Error {}

async function detachedResponse(response: Response) {
  // Read the bounded receipt body before releasing/closing its connection-bound
  // abort signal. Otherwise a successful header response could lose its body.
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const item = await reader.read();
        if (item.done) break;
        size += item.value.byteLength;
        if (size > 65536) { await reader.cancel(); throw new Error("handoff_response_too_large"); }
        chunks.push(item.value);
      }
    } finally { reader.releaseLock(); }
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new Response([204, 205, 304].includes(response.status) ? null : body, {
    status: response.status, statusText: response.statusText, headers: response.headers,
  });
}

export async function withCoordinatedHandoff(
  factory: HandoffSessionFactory, attemptId: string, token: string,
  message: ResendMessage, invoke: (signal: AbortSignal) => Promise<Response>,
) {
  let session: HandoffSession | undefined;
  try {
    session = await factory();
    await session.begin();
    const decision = await session.authorize(attemptId, token, message);
    if (decision?.allowed !== true) {
      if (decision?.allowed === false && decision.no_handoff === true) throw new HandoffDeniedError(decision.reason || "handoff_stopped");
      throw new Error("handoff_unverified");
    }
    if (await session.verifyIdentity() !== true || session.signal.aborted) throw new Error("handoff_connection_unverified");
    // No await between the liveness check and invoking transport. The dedicated
    // transaction retains the recipient lock until transport returns or fails.
    const response = await detachedResponse(await invoke(session.signal));
    await session.commit();
    return response;
  } catch (error) {
    try { await session?.rollback(); } catch { /* Preserve uncertainty; never resend. */ }
    throw error;
  } finally {
    await session?.close();
  }
}
