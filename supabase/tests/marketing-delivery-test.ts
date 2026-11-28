import { deliverMarketingEmail, recoverMarketingHistory } from "../functions/_shared/marketing-delivery.ts";
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
const options = { messageType: "prospecting", recipient: "qa@example.invalid", to: "qa@example.invalid", from: "QA <qa@example.invalid>", subject: "QA", text: "QA only", idempotencyKey: "approved-outreach/qa" };
const accepted = { sent: true, reserved: true, providerMessageId: "qa-receipt", reason: null, status: 200 };

for (const scenario of ["normal", "claim_error", "pending", "uncertain", "recorded", "accepted", "reservation_denied", "timeout", "throw", "receipt_error", "history_error"]) {
  Deno.test(`marketing delivery: ${scenario}`, async () => {
    const calls: Array<{name: string; args: any}> = []; let sends = 0;
    const db = { from() { throw Error("not used"); }, rpc(name: string, args: any) {
      calls.push({name,args});
      if (name === "begin_marketing_email_attempt") return Promise.resolve({data: { allowed: !["pending","uncertain","recorded","accepted"].includes(scenario), attempt_id: "qa-attempt", status: scenario }, error: scenario === "claim_error" ? {message:"database unavailable"} : null});
      if (name === "settle_marketing_email_attempt") return Promise.resolve({data: {}, error: scenario === "receipt_error" ? {message:"save failed"} : null});
      if (name === "finalize_marketing_email_attempt") return Promise.resolve({data: {finalized:true}, error: scenario === "history_error" ? {message:"history failed"} : null});
      throw Error(name);
    }};
    const result = await deliverMarketingEmail(db, "qa", null, options, (() => {
      sends++;
      if (scenario === "throw") throw Error("worker error after provider acceptance");
      return Promise.resolve(scenario === "reservation_denied" ? {...accepted,sent:false,reserved:false,providerMessageId:null,reason:"off"}
        : scenario === "timeout" ? {...accepted,sent:false,providerMessageId:null,reason:"timeout",status:null} : accepted);
    }) as never);
    const claimed = !["claim_error","pending","uncertain","recorded","accepted"].includes(scenario);
    assert(sends === (claimed ? 1 : 0), "only fresh claims may call provider");
    assert(result.recorded === (scenario === "normal"), "success requires committed history");
    if (scenario === "reservation_denied") assert(result.blocked, "denied reservation can retry safely");
    if (["timeout","throw"].includes(scenario)) {
      const settlement = calls.find(c=>c.name === "settle_marketing_email_attempt");
      assert(settlement?.args.p_reserved === true && settlement.args.p_provider_message_id === null, "ambiguous call must hold for review");
    }
    if (scenario === "receipt_error") assert(!calls.some(c=>c.name === "finalize_marketing_email_attempt"), "no finalization without saved receipt");
    if (scenario === "history_error") assert(result.attemptId === "qa-attempt" && result.providerMessageId === "qa-receipt", "return evidence for history-only recovery");
  });
}

Deno.test("marketing recovery records accepted receipts without sending or reserving", async () => {
  const calls: string[] = [];
  const q: any = { select(){return q;},eq(){return q;},order(){return q;},limit(){return Promise.resolve({data:[{id:"a"},{id:"b"}],error:null});} };
  const db={from(table:string){assert(table === "marketing_email_attempts","query ledger only");return q;},rpc(name:string){calls.push(name);return Promise.resolve({data:{finalized:true},error:null});}};
  const result=await recoverMarketingHistory(db,"prospecting");
  assert(result.recovered === 2 && !result.errors,"both histories repaired");
  assert(calls.every(n=>n === "finalize_marketing_email_attempt"),"no quota or provider call during recovery");
});
