import { handleManualEnrichment } from "../functions/enrich-approved-apollo-contact/handler.ts";
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
const id = "11111111-1111-4111-8111-111111111111";
const receipt = "22222222-2222-4222-8222-222222222222";
for (const mode of ["auth", "bad_id", "no_key", "claim_error", "claim_denied", "success", "unmatched", "timeout", "http_error", "malformed", "wrong_identity", "extra_person", "receipt_error", "finalize_error", "hold_error", "parallel"] as const) {
  Deno.test(`manual one-contact worker: ${mode}`, async () => {
    let state = "queued", fetches = 0, held = 0, finalized = 0;
    let saved: any = undefined;
    const rpcNames: string[] = [];
    const deps = {
      authorize: async () => mode === "auth" ? new Response("Unauthorized", { status: 401 }) : null,
      env: () => mode === "no_key" ? undefined : "synthetic-qa-key",
      createClient: () => ({ rpc: async (name: string, args: any) => {
        rpcNames.push(name);
        if (name === "claim_manual_apollo_enrichment") {
          assert(args.p_request_id === id && args.p_receipt_id === receipt, "exact approval reference");
          if (mode === "claim_error") return { data: null, error: {} };
          if (mode === "claim_denied" || state !== "queued") return { data: { allowed: false }, error: null };
          state = "attempting";
          return { data: { allowed: true, person_id: "qa-provider-person" }, error: null };
        }
        if (name === "record_manual_apollo_enrichment") {
          assert(state === "attempting", "claim before receipt");
          saved = args.p_response;
          if (mode === "receipt_error") return { error: {} };
          state = "accepted";
          return { error: null };
        }
        if (name === "finalize_manual_apollo_enrichment") {
          assert(state === "accepted", "durable receipt before capture");
          finalized++;
          if (mode === "finalize_error") return { data: null, error: {} };
          state = "completed";
          return { data: { status: mode === "unmatched" ? "no_match" : "completed", actual_credits: null, billing_verified: false }, error: null };
        }
        if (name === "hold_manual_apollo_enrichment") {
          held++;
          assert(!String(args.p_reason).includes("private-provider-detail"), "sanitized error");
          if (state === "attempting") state = "uncertain";
          return { error: mode === "hold_error" ? {} : null };
        }
        throw Error(`Unexpected RPC ${name}`);
      } }),
      fetcher: async (input: any, options: any) => {
        fetches++;
        assert(state === "attempting", "claim committed before paid request");
        const url = new URL(String(input));
        assert(url.origin === "https://api.apollo.io" && url.pathname === "/api/v1/people/bulk_match", "fixed official endpoint");
        for (const flag of ["reveal_personal_emails", "reveal_phone_number", "run_waterfall_email", "run_waterfall_phone"]) assert(url.searchParams.get(flag) === "false", "all extra reveal/waterfall flags off");
        assert(options.redirect === "error", "no credential forwarding to redirects");
        const details = JSON.parse(options.body).details;
        assert(details.length === 1 && details[0].id === "qa-provider-person" && Object.keys(details[0]).length === 1, "one exact person id only");
        if (["timeout", "hold_error"].includes(mode)) throw Error("private-provider-detail");
        if (mode === "http_error") return new Response("private-provider-detail", { status: 429 });
        if (mode === "malformed") return Response.json({ unexpected: true });
        const person = { id: mode === "wrong_identity" ? "other-person" : "qa-provider-person", email: "qa@example.invalid", phone_numbers: ["private-phone"], personal_emails: ["private-email"], organization: { primary_domain: "example.invalid", phone: "private-phone" } };
        return Response.json({ matches: mode === "unmatched" ? [null] : mode === "extra_person" ? [person, person] : [person] });
      },
    };
    const request = () => new Request("https://example.invalid/qa", { method: "POST", body: JSON.stringify({ request_id: mode === "bad_id" ? "invalid" : id, receipt_id: receipt }) });
    if (mode === "parallel") {
      const replies = await Promise.all([handleManualEnrichment(request(), deps as never), handleManualEnrichment(request(), deps as never)]);
      assert(fetches === 1 && replies.map(r => r.status).sort().join() === "200,409", "parallel replay has one provider call");
      return;
    }
    const reply = await handleManualEnrichment(request(), deps as never);
    const raw = await reply.text();
    assert(!raw.includes("private-") && !raw.includes("qa@example.invalid") && !raw.includes("synthetic-qa-key"), "no private provider details in response");
    if (["auth", "bad_id", "no_key", "claim_error", "claim_denied"].includes(mode)) assert(fetches === 0, "denial before provider");
    else assert(fetches === 1, "exactly one provider attempt; no retries");
    if (["success", "unmatched"].includes(mode)) {
      assert(reply.status === 200 && finalized === 1 && held === 0, "honest completed result");
      assert(JSON.parse(raw).actual_credits === null && JSON.parse(raw).billing_verified === false, "never invent actual billing");
    } else if (!["auth", "bad_id", "no_key", "claim_error", "claim_denied"].includes(mode)) assert(reply.status === 503 && held === 1, "uncertain outcomes held");
    if (saved && typeof saved === "object") assert(!JSON.stringify(saved).includes("private-"), "receipt discards personal/phone fields");
    if (mode === "finalize_error") {
      assert(state === "accepted", "saved result retained for no-cost recovery");
      const second = await handleManualEnrichment(request(), deps as never);
      assert(second.status === 409 && fetches === 1, "finalization retry cannot resubmit provider");
    }
    if (mode === "receipt_error") assert(!rpcNames.includes("finalize_manual_apollo_enrichment"), "cannot capture without saved receipt");
  });
}
