import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { authorizeWebhook, serviceClient } from "../_shared/runtime.ts";

// Uses the existing discovery service authority; never searches for people,
// enriches contacts, sends mail, creates a checkout, or changes provider settings.
Deno.serve(async (request) => {
  const denied = await authorizeWebhook(request, "APOLLO_DISCOVERY_WEBHOOK_SECRET");
  if (denied) return denied;
  const db = serviceClient();
  const checks: Record<string, unknown> = { apollo: false, resend: false, stripe: false, external_messages: 0, credits_consumed: 0 };
  const problems: string[] = [];
  async function get(url: string, key: string | undefined, header = "Authorization") {
    if (!key) throw new Error("missing_key");
    return await fetch(url, { headers: { [header]: header === "Authorization" ? `Bearer ${key}` : key }, signal: AbortSignal.timeout(15_000) });
  }
  try {
    const response = await get("https://api.apollo.io/api/v1/auth/health", Deno.env.get("APOLLO_API_KEY"), "x-api-key");
    const body = await response.json().catch(() => ({}));
    checks.apollo = response.ok && body.is_logged_in === true;
    checks.apollo_status = response.status;
    if (!checks.apollo) problems.push("Apollo authentication needs attention");
  } catch { problems.push("Apollo connection unavailable"); }
  try {
    const cfg = await db.from("system_config").select("prospecting_from_email").eq("id", true).single();
    if (cfg.error) throw cfg.error;
    const domain = String(cfg.data?.prospecting_from_email || "").replace(/.*</, "").replace(/>.*/, "").split("@")[1]?.toLowerCase();
    const response = await get("https://api.resend.com/domains", Deno.env.get("RESEND_API_KEY"));
    const body = await response.json();
    checks.resend = response.ok && Boolean(domain) && body.data?.some((d: { name: string; status: string }) => d.name === domain && d.status === "verified");
    checks.resend_status = response.status;
    if (!checks.resend) problems.push("Prospecting sender domain verification is incomplete");
  } catch { problems.push("Sending-domain connection unavailable"); }
  try {
    const response = await get("https://api.stripe.com/v1/account", Deno.env.get("STRIPE_SECRET_KEY"));
    const body = await response.json();
    checks.stripe = response.ok && body.charges_enabled === true;
    checks.stripe_status = response.status;
    if (!checks.stripe) problems.push("Stripe account readiness needs attention");
  } catch { problems.push("Stripe account connection unavailable"); }
  checks.problems = problems;
  const saved = await db.from("agent_log").insert({ agent_name: "sales-provider-check", action: "check_connections", outcome: "completed", decision: checks });
  if (saved.error) return Response.json({ error: "check_record_failed" }, { status: 503 });
  return Response.json(checks);
});
