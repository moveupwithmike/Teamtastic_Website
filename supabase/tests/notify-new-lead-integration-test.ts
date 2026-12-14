import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { handleLeadNotification } from "../functions/notify-new-lead/handler.ts";

const leadId = "11111111-1111-4111-8111-111111111111";
type Row = Record<string, unknown>;
type Options = { crmError?: boolean; classificationError?: boolean; prospectClass?: string; held?: boolean; synthetic?: boolean; sendFailure?: boolean; blocked?: boolean; hostLanguage?: string; lead?: Row };
function fixture(options: Options = {}) {
  const rows: Row[] = [
    { id: "customer", lead_id: leadId, notification_type: "customer_confirmation", status: options.held ? "review_required" : "pending", attempts: 0 },
    { id: "internal", lead_id: leadId, notification_type: "internal_email", status: "pending", attempts: 0 },
  ];
  const sends: Row[] = [];
  const messages: Row[] = [];
  const logs: Row[] = [];
  const client = {
    rpc: () => Promise.resolve(options.crmError ? { data: null, error: { message: "task write failed", code: "23514" } } : { data: "newly-synced-prospect", error: null }),
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      let mutation: Row | null = null;
      let inserted: Row | null = null;
      let returning = false;
      const query = {
        select() { returning = true; return query; },
        eq(key: string, value: unknown) { filters.push([key, value]); return query; },
        in(key: string, value: unknown[]) { filters.push([key, value]); return query; },
        update(value: Row) { mutation = value; return query; },
        insert(value: Row) { inserted = value; return query; },
        maybeSingle() { return resolve(); },
        then(onfulfilled: (result: unknown) => unknown, onrejected?: (reason: unknown) => unknown) { return resolve().then(onfulfilled, onrejected); },
      };
      function resolve() {
        let data: unknown = null;
        let error: unknown = null;
        if (table === "leads") data = { id: leadId, email: "owner@example.com", name: "Owner QA", created_at: new Date().toISOString(), context: { synthetic_test: options.synthetic, host_language: options.hostLanguage }, ...options.lead };
        if (table === "production_record_classification_status") {
          const recordType = filters.find(([k]) => k === "record_type")?.[1];
          data = { classification: recordType === "prospect" ? options.prospectClass || "production" : "production" };
          if (options.classificationError) error = { message: "classification unavailable" };
        }
        if (table === "notification_deliveries") {
          const matching = rows.filter(row => filters.every(([key, value]) => Array.isArray(value) ? value.includes(row[key]) : row[key] === value));
          if (mutation) matching.forEach(row => Object.assign(row, mutation));
          data = returning && matching.length ? { ...matching[0] } : null;
        }
        if (table === "messages" && inserted) messages.push(inserted);
        if (table === "agent_log" && inserted) logs.push(inserted);
        return Promise.resolve({ data, error });
      }
      return query;
    },
  };
  const dependencies = {
    authorize: () => Promise.resolve(null), createClient: () => client,
    sendEmail: async (_client: unknown, message: Row) => {
      sends.push(message);
      await Promise.resolve();
      return { sent: !options.sendFailure && !options.blocked, reserved: !options.blocked,
        providerMessageId: options.sendFailure || options.blocked ? null : `email-${sends.length}`,
        reason: options.sendFailure ? "provider unavailable" : options.blocked ? "inbound_auto_reply_disabled" : null, status: options.sendFailure ? 500 : 200 };
    },
  };
  const run = () => handleLeadNotification(new Request("https://example.test/notify", { method: "POST", body: JSON.stringify({ lead_id: leadId }) }), dependencies as never);
  return { run, sends, rows, messages, logs };
}

Deno.test("new inquiry sends both notifications once even under concurrent retries", async () => {
  Deno.env.set("INTERNAL_NOTIFICATION_EMAIL", "owner@example.com");
  const f = fixture({ hostLanguage: "es" });
  const responses = await Promise.all([f.run(), f.run()]);
  responses.forEach(r => assertEquals(r.status, 200));
  assertEquals(f.sends.length, 2);
  assertEquals(f.messages.length, 2);
  const internal = f.sends.find(message => message.messageType === "internal_notification");
  assertEquals(String(internal?.html).includes("Preferred host language: Spanish"), true);
  assertEquals(f.sends.find(message => message.messageType === "inbound_confirmation")?.subject, "Your Teamtastic recommendation is ready");
  assertEquals(f.rows.map(row => row.status), ["sent", "sent"]);
  await f.run();
  assertEquals(f.sends.length, 2);
});
Deno.test("Game Show inquiry confirmation includes the requested date and headcount", async () => {
  Deno.env.set("INTERNAL_NOTIFICATION_EMAIL", "owner@example.com");
  const f = fixture({
    lead: {
      lead_source: "virtual_team_building_money_page",
      package_interest: "starter-game-show",
      preferred_event_date: "2026-12-22",
      team_size: "10",
    },
  });
  assertEquals((await f.run()).status, 200);
  const confirmation = f.sends.find(message => message.messageType === "inbound_confirmation");
  assertEquals(confirmation?.subject, "We received your Teamtastic Game Show date request");
  assertStringIncludes(String(confirmation?.html), "<strong>Requested date</strong></dt><dd>December 22, 2026</dd>");
  assertStringIncludes(String(confirmation?.html), "<strong>Number of players</strong></dt><dd>10</dd>");
  assertStringIncludes(String(confirmation?.html), "follow up within one business day to confirm availability");
  assertStringIncludes(String(confirmation?.text), "\nRequested date: December 22, 2026\nNumber of players: 10\n\n");
});
Deno.test("CRM failure returns an error and sends nothing", async () => {
  const f = fixture({ crmError: true });
  assertEquals((await f.run()).status, 503);
  assertEquals(f.sends.length, 0);
  assertEquals(f.logs[0].error, "sync CRM: task write failed (code: 23514)");
});
Deno.test("classification lookup failure fails closed", async () => {
  const f = fixture({ classificationError: true });
  assertEquals((await f.run()).status, 503);
  assertEquals(f.sends.length, 0);
});
Deno.test("newly linked non-production prospect suppresses first inquiry notifications", async () => {
  const f = fixture({ prospectClass: "test_qa" });
  assertEquals((await f.run()).status, 200);
  assertEquals(f.sends.length, 0);
  assertEquals(f.rows.map(row => row.status), ["test_suppressed", "test_suppressed"]);
});
Deno.test("held customer confirmation stays held when internal alert retries", async () => {
  const f = fixture({ held: true });
  assertEquals((await f.run()).status, 200);
  assertEquals(f.sends.length, 1);
  assertEquals(f.sends[0].messageType, "internal_notification");
  assertEquals(f.rows[0].status, "review_required");
});
Deno.test("provider failures are recorded and reported as retryable errors", async () => {
  const f = fixture({ sendFailure: true });
  assertEquals((await f.run()).status, 503);
  assertEquals(f.rows.map(row => row.status), ["failed", "failed"]);
  assertEquals(f.rows.map(row => row.attempts), [1, 1]);
});
Deno.test("disabled sending remains pending without consuming attempts", async () => {
  const f = fixture({ blocked: true });
  assertEquals((await f.run()).status, 200);
  assertEquals(f.rows.map(row => row.status), ["pending", "pending"]);
  assertEquals(f.rows.map(row => row.attempts), [0, 0]);
});
