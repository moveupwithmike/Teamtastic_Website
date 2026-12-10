import { authorizeWebhook, serviceClient } from "../_shared/runtime.ts";

// A durable database claim commits before this worker makes its single request.
// No queue recovery, batch expansion, waterfall, redirect or provider retry.
export async function handleManualEnrichment(request: Request, deps = {
  authorize: authorizeWebhook, createClient: serviceClient, fetcher: fetch,
  env: (key: string) => Deno.env.get(key),
}) {
  const denied = await deps.authorize(request, "APOLLO_ENRICHMENT_WEBHOOK_SECRET");
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(body?.request_id || "") || !uuid.test(body?.receipt_id || "")) {
    return Response.json({ error: "invalid_approval_reference" }, { status: 400 });
  }
  const key = deps.env("APOLLO_API_KEY");
  if (!key) return Response.json({ error: "provider_key_missing" }, { status: 503 });
  const db = deps.createClient();
  const claimed = await db.rpc("claim_manual_apollo_enrichment", {
    p_request_id: body.request_id, p_receipt_id: body.receipt_id,
  });
  if (claimed.error || !claimed.data?.allowed || !claimed.data?.person_id) {
    return Response.json({ error: "approval_not_claimable", provider_called: false }, { status: 409 });
  }
  let stage = "provider";
  try {
    const url = new URL("https://api.apollo.io/api/v1/people/bulk_match");
    for (const flag of ["reveal_personal_emails", "reveal_phone_number", "run_waterfall_email", "run_waterfall_phone"]) url.searchParams.set(flag, "false");
    const response = await deps.fetcher(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(25_000),
      headers: { "x-api-key": key, "Content-Type": "application/json", Accept: "application/json", "Cache-Control": "no-cache" },
      body: JSON.stringify({ details: [{ id: claimed.data.person_id }] }),
    });
    if (!response.ok) throw Error("provider_failure");
    const payload = await response.json();
    // Current standard API: unmatched entries are null. Any extra person is held.
    if (!Array.isArray(payload?.matches) || payload.matches.length !== 1) throw Error("invalid_provider_shape");
    const person = payload.matches[0];
    if (person !== null && (!person || String(person.id) !== claimed.data.person_id)) throw Error("provider_identity_mismatch");
    const pick = (value: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter(k => value?.[k] != null).map(k => [k, String(value[k]).slice(0, 1000)]));
    const snapshot = person === null ? null : {
      ...pick(person, ["id", "email", "email_status", "first_name", "last_name", "name", "title", "linkedin_url", "match_confidence"]),
      organization: pick(person.organization || {}, ["id", "primary_domain", "website_url", "name", "industry", "estimated_num_employees", "country"]),
    };
    stage = "receipt";
    const saved = await db.rpc("record_manual_apollo_enrichment", { p_request_id: body.request_id, p_response: snapshot });
    if (saved.error) throw Error("receipt_failed");
    stage = "finalization";
    const finished = await db.rpc("finalize_manual_apollo_enrichment", { p_request_id: body.request_id });
    if (finished.error || !finished.data) throw Error("finalization_failed");
    return Response.json({ ...finished.data, send_enabled: false, provider_calls: 1 });
  } catch {
    const held = await db.rpc("hold_manual_apollo_enrichment", { p_request_id: body.request_id, p_reason: `${stage}_failed_do_not_resubmit` });
    return Response.json({ error: held.error ? "hold_receipt_failed_do_not_resubmit" : "manual_enrichment_held_do_not_resubmit", send_enabled: false, provider_resubmission_allowed: false }, { status: 503 });
  }
}
