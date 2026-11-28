import { handleNurtureRequest } from "../functions/send-nurture-emails/handler.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

type Call = { method: string; args: unknown[] };

function fakeQuery(
  table: string,
  writes: Array<{ table: string; value: unknown }>,
  leadOverrides: Record<string, unknown> = {},
  errorTable = "",
) {
  const calls: Call[] = [];
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "lte", "gte", "in", "order", "limit"]) {
    query[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return query;
    };
  }
  for (const method of ["insert", "upsert"]) {
    query[method] = (value: unknown) => {
      calls.push({ method, args: [value] });
      writes.push({ table, value });
      return query;
    };
  }
  query.then = (resolve: (value: unknown) => unknown) => {
    if (table === errorTable) return Promise.resolve(resolve({data:null,error:{message:"query failed"}}));
    if (table === "leads") {
      return Promise.resolve(resolve({
        data: [{
          id: "lead_1",
          prospect_id: "prospect_1",
          email: "buyer@example.com",
          name: "Jordan",
          submission_id: "submission_1",
          recommendation_key: "social",
          lead_source: "event_quiz",
          audience_type: "corporate",
          created_at: "2026-08-14T12:00:00.000Z",
          ...leadOverrides,
        }],
        error: null,
      }));
    }
    if (table === "notification_deliveries" && calls.some((call) => call.method === "select")) {
      return Promise.resolve(resolve({ data: [], error: null }));
    }
    return Promise.resolve(resolve({ data: null, error: null }));
  };
  return query;
}

Deno.test("send-nurture-emails handles an authenticated due lead end to end", async () => {
  const writes: Array<{ table: string; value: unknown }> = [];
  const sends: Array<Record<string, unknown>> = [];
  const client = {
    from(table: string) {
      return fakeQuery(table, writes);
    },
    rpc(name: string) {
      if (name === "lead_nurture_stop_reason") return Promise.resolve({ data: null, error: null });
      if (name === "lead_has_paid_hosted_event") return Promise.resolve({ data: false, error: null });
      if (name === "begin_marketing_email_attempt") return Promise.resolve({ data: { allowed: true, attempt_id: "attempt_1" }, error: null });
      if (name === "settle_marketing_email_attempt") return Promise.resolve({ data: { status: "accepted" }, error: null });
      if (name === "finalize_marketing_email_attempt") { writes.push({ table: "atomic_finalizer", value: name }); return Promise.resolve({ data: { finalized: true }, error: null }); }
      throw new Error(`unexpected rpc: ${name}`);
    },
  };

  const response = await handleNurtureRequest(new Request("https://example.test/functions/v1/send-nurture-emails", {
    method: "POST",
  }), {
    authorize: () => Promise.resolve(null),
    createClient: () => client,
      sendEmail: (_client: unknown, options: Record<string, unknown>) => {
      sends.push(options as unknown as Record<string, unknown>);
      return Promise.resolve({ sent: true, reserved: true, providerMessageId: "email_1", reason: null, status: 200 });
    },
    now: () => Date.parse("2026-08-16T12:00:00.000Z"),
  } as never);

  assert(response.status === 200, "expected a successful handler response");
  const payload = await response.json();
  assert(payload.processed === 1 && payload.sent === 1, "expected one processed and sent lead");
  assert(sends.length === 1, "expected one email delivery");
  assert(sends[0].idempotencyKey === "nurture/lead_1/nurture_day1", "expected a stable idempotency key");
  assert(writes.some((write) => write.table === "atomic_finalizer"), "expected receipt and message to be recorded atomically");
});

Deno.test("send-nurture-emails routes a family lead into the private-event sequence", async () => {
  const writes: Array<{ table: string; value: unknown }> = [];
  const sends: Array<Record<string, unknown>> = [];
  const familyLead = {
    id: "family_lead_1",
    email: "family@example.com",
    submission_id: "family_submission_1",
    lead_source: "michael_family_concierge",
    audience_type: "family",
    group_name: "Rivera Family",
    occasion: "reunion",
  };
  const client = {
    from(table: string) {
      return fakeQuery(table, writes, familyLead);
    },
    rpc(name: string) {
      if (name === "lead_nurture_stop_reason") return Promise.resolve({ data: null, error: null });
      if (name === "lead_has_paid_hosted_event") return Promise.resolve({ data: false, error: null });
      if (name === "begin_marketing_email_attempt") return Promise.resolve({ data: { allowed: true, attempt_id: "attempt_1" }, error: null });
      if (name === "settle_marketing_email_attempt") return Promise.resolve({ data: { status: "accepted" }, error: null });
      if (name === "finalize_marketing_email_attempt") { writes.push({ table: "atomic_finalizer", value: name }); return Promise.resolve({ data: { finalized: true }, error: null }); }
      throw new Error(`unexpected rpc: ${name}`);
    },
  };

  const response = await handleNurtureRequest(new Request("https://example.test/functions/v1/send-nurture-emails", {
    method: "POST",
  }), {
    authorize: () => Promise.resolve(null),
    createClient: () => client,
    sendEmail: (_client: unknown, options: Record<string, unknown>) => {
      sends.push(options);
      return Promise.resolve({ sent: true, reserved: true, providerMessageId: "email_family_1", reason: null, status: 200 });
    },
    now: () => Date.parse("2026-08-16T12:00:00.000Z"),
  } as never);

  assert(response.status === 200, "expected a successful handler response");
  assert(sends.length === 1, "expected one family email delivery");
  assert(sends[0].idempotencyKey === "nurture/family_lead_1/family_nurture_day2", "expected the family sequence idempotency key");
  assert(String(sends[0].subject).includes("Rivera Family"), "expected family-specific copy");
});

for (const scenario of ["nurture_disabled", "replied", "suppressed", "stop_error", "paid_error", "delivery_history_error", "receipt_error", "finalize_error"]) {
  Deno.test(`nurture handler fails closed: ${scenario}`, async () => {
    let sends=0; const writes: Array<{table:string;value:unknown}>=[];
    const client={from(table:string){return fakeQuery(table,writes,{},scenario === "delivery_history_error"?"notification_deliveries":"");},rpc(name:string){
      if(name === "lead_nurture_stop_reason")return Promise.resolve({data:["nurture_disabled","replied","suppressed"].includes(scenario)?scenario:null,error:scenario === "stop_error"?{message:"stop read failed"}:null});
      if(name === "lead_has_paid_hosted_event")return Promise.resolve({data:false,error:scenario === "paid_error"?{message:"paid read failed"}:null});
      if(name === "begin_marketing_email_attempt")return Promise.resolve({data:{allowed:true,attempt_id:"attempt"},error:null});
      if(name === "settle_marketing_email_attempt")return Promise.resolve({data:{},error:scenario === "receipt_error"?{message:"receipt save failed"}:null});
      if(name === "finalize_marketing_email_attempt")return Promise.resolve({data:{finalized:true},error:scenario === "finalize_error"?{message:"history save failed"}:null});
      throw Error(name);
    }};
    const response=await handleNurtureRequest(new Request("https://example.invalid/qa"),{authorize:()=>Promise.resolve(null),createClient:()=>client,now:()=>Date.parse("2026-08-16T12:00:00Z"),sendEmail:()=>{sends++;return Promise.resolve({sent:true,reserved:true,providerMessageId:"qa-only",reason:null,status:200});}} as never);
    const payload=await response.json();
    assert(payload.sent === 0,"must never report incomplete or blocked delivery as sent");
    assert(sends === (["receipt_error","finalize_error"].includes(scenario)?1:0),"stop and read failures prevent provider calls");
    assert(response.status === (["nurture_disabled","replied","suppressed"].includes(scenario)?200:500),"errors must be visible");
  });
}
