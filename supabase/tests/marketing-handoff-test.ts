import { deliverMarketingEmail } from "../functions/_shared/marketing-delivery.ts";
import { sendViaResend } from "../functions/_shared/email.ts";
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
const factory = async () => ({ signal: new AbortController().signal, begin: async()=>{}, authorize: async()=>({allowed:true}), verifyIdentity: async()=>true, commit: async()=>{}, rollback: async()=>{}, close: async()=>{} });
const base = { handoffSessionFactory: factory, messageType: "prospecting", recipient: "fictional@example.invalid", to: "fictional@example.invalid",
  from: "QA <qa@example.invalid>", subject: "Fictional subject", text: "Fictional approved body", idempotencyKey: "approved-outreach/fictional", apiKey: "fictional-not-a-provider-key" };
for (const scenario of ["allowed", "reply", "suppressed", "error", "missing", "malformed", "already_authorized"]) {
  Deno.test(`marketing final handoff: ${scenario}`, async () => {
    let fetches = 0; const calls: Array<{ name: string; args: any }> = [];
    const db = { from() { throw Error("No table access expected"); }, rpc(name: string, args: any) {
      calls.push({ name, args });
      const data = name === "begin_marketing_email_attempt" ? { allowed: true, attempt_id: "fictional" }
        : name === "reserve_email_send" ? { allowed: true }
        : name === "prepare_marketing_email_handoff" ? scenario === "missing" ? null
          : scenario === "malformed" ? { allowed: "true" }
          : { allowed: scenario === "allowed", reason: scenario, handoff_token: "fictional-token", no_handoff: ["reply", "suppressed"].includes(scenario) }
        : name === "finalize_marketing_email_attempt" ? { finalized: true } : {};
      return Promise.resolve({ data, error: name === "prepare_marketing_email_handoff" && scenario === "error" ? { message: "Lost response" } : null });
    } };
    const result = await deliverMarketingEmail(db, "fictional", null, { ...base, fetcher: () => { fetches++; return Promise.resolve(Response.json({ id: "fictional-receipt" })); } });
    assert(fetches === (scenario === "allowed" ? 1 : 0), "only positively verified handoff may call fake provider");
    assert(result.recorded === (scenario === "allowed"), "only accepted receipt may finalize");
    const reserve = calls.findIndex(x => x.name === "reserve_email_send"), gate = calls.findIndex(x => x.name === "prepare_marketing_email_handoff");
    assert(reserve >= 0 && gate > reserve, "fresh gate must follow quota reservation");
    const payload = calls[gate].args.p_message;
    assert(payload.to === base.to && payload.subject === base.subject && payload.text === base.text, "gate validates actual transport payload");
    const settled = calls.find(x => x.name === "settle_marketing_email_attempt");
    assert(settled?.args.p_reserved === !["reply", "suppressed"].includes(scenario), "unverified response must remain uncertain, not retryable");
  });
}
Deno.test("direct prospecting transport without handoff guard cannot call provider", async () => {
  let fetches = 0;
  const db = { rpc: () => Promise.resolve({ data: { allowed: true }, error: null }) };
  const r = await sendViaResend(db, { ...base, fetcher: () => { fetches++; return Promise.resolve(Response.json({ id: "should-not-exist" })); } });
  assert(fetches === 0 && r.handoffDenied === true && !r.sent, "missing guard fails closed");
});
