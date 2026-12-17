// Read-only diagnostics: never persist provider messages, metadata or credentials.
const knownReasons = new Set([
  "USER_PERMISSION_DENIED", "CUSTOMER_NOT_ENABLED", "CUSTOMER_NOT_FOUND",
  "GOOGLE_ACCOUNT_USER_AND_ADS_USER_MISMATCH", "NOT_ADS_USER",
  "OAUTH_TOKEN_INVALID", "OAUTH_TOKEN_EXPIRED", "OAUTH_TOKEN_REVOKED",
  "ACCESS_TOKEN_SCOPE_INSUFFICIENT", "SERVICE_DISABLED", "CONSUMER_INVALID",
  "BILLING_DISABLED", "IAM_PERMISSION_DENIED", "RATE_LIMIT_EXCEEDED",
  "RESOURCE_EXHAUSTED", "PROJECT_DISABLED",
]);
const MAX_ERROR_BYTES = 16_384;

async function boundedErrorBody(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  try {
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ERROR_BYTES) return null;
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
  finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

export async function googleAdsReadError(response: Response): Promise<Error> {
  const body = await boundedErrorBody(response) as { error?: { details?: unknown } } | null;
  const details = body?.error?.details;
  const reasons: string[] = [];
  if (Array.isArray(details)) for (const detail of details) {
    if (detail?.["@type"] === "type.googleapis.com/google.rpc.ErrorInfo") {
      if (knownReasons.has(detail.reason)) reasons.push(detail.reason);
    } else if (/^type\.googleapis\.com\/google\.ads\.googleads\.v\d+\.errors\.GoogleAdsFailure$/.test(detail?.["@type"] || "") && Array.isArray(detail.errors)) {
      for (const error of detail.errors) for (const key of ["authorizationError", "authenticationError", "quotaError"]) {
        const reason = error?.errorCode?.[key];
        if (knownReasons.has(reason)) reasons.push(reason);
      }
    }
  }
  const reason = [...new Set(reasons)].sort()[0];
  return new Error(`google_ads_search_${response.status}${reason ? `__${reason.toLowerCase()}` : ""}`);
}
