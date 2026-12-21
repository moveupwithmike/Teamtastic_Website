// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
const admin = vi.fn();
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => admin() }));
const secret = "whsec_" + Buffer.from("fictional-qa-webhook-key-32-bytes!!").toString("base64");
const bounced = () => ({ type: "email.bounced", data: { email_id: "qa_message", to: ["fictional@example.invalid"], bounce_type: "Hard" } });
function request(event, id = "msg_qa_receipt") {
  const body = JSON.stringify(event), time = new Date();
  return new Request("https://example.invalid/api/resend/webhook", { method: "POST", body, headers: {
    "svix-id": id, "svix-timestamp": String(Math.floor(time.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign(id, time, body),
  } });
}
function fixture(failure) {
  const events = new Map(), suppressed = new Map(), operations = [];
  let remaining = failure ? 1 : 0;
  const fail = name => name === failure && remaining-- > 0;
  const db = createSupabaseAdminMock({ tables: {
    resend_webhook_events: ({ calls, eqValue }) => {
      if (calls.some(c => c.method === "insert")) {
        const row = calls.find(c => c.method === "insert").args[0];
        if (events.has(row.svix_id)) return { data: null, error: { code: "23505" } };
        events.set(row.svix_id, structuredClone(row)); return { data: null, error: null };
      }
      if (fail("lookup")) return { data: null, error: { code: "DOWN" } };
      return { data: events.get(eqValue("svix_id")) || null, error: null };
    },
    suppression_list: ({ calls }) => {
      operations.push("suppression");
      if (fail("suppression")) return { data: null, error: { code: "DOWN" } };
      const row = calls.find(c => c.method === "upsert").args[0];
      if (!suppressed.has(row.email.toLowerCase())) suppressed.set(row.email.toLowerCase(), row);
      return { data: null, error: null };
    },
    messages: ({ calls }) => { operations.push({ messageUpdate: calls }); return { data: null, error: fail("message") ? { code: "DOWN" } : null }; },
  }, rpc: { check_outbound_deliverability: () => { operations.push("deliverability"); return { data: {}, error: fail("deliverability") ? { code: "DOWN" } : null }; } } });
  admin.mockReturnValue(db); return { db, events, suppressed, operations };
}
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("RESEND_WEBHOOK_SECRET", secret); });
afterEach(() => vi.unstubAllEnvs());
describe("bounce receipt recovery with real signed fictional payloads", () => {
  for (const failure of ["suppression", "message", "deliverability"]) it(`does not acknowledge ${failure} failure; signed duplicate repairs without another receipt`, async () => {
    const f = fixture(failure), { POST } = await import("./route");
    expect((await POST(request(bounced()))).status).toBe(500);
    expect(f.events.size).toBe(1);
    const response = await POST(request(bounced()));
    expect(response.status).toBe(200); expect(await response.json()).toEqual({ received: true, duplicate: true });
    expect(f.events.size).toBe(1); expect(f.suppressed.size).toBe(1);
    expect(f.db.rpc).toHaveBeenCalledWith("check_outbound_deliverability");
  });
  it("replays an already successful receipt without duplicate suppression records", async () => {
    const f = fixture(), { POST } = await import("./route");
    expect((await POST(request(bounced()))).status).toBe(200);
    expect((await POST(request(bounced()))).status).toBe(200);
    expect(f.events.size).toBe(1); expect(f.suppressed.size).toBe(1);
  });
  it("rejects a different signed payload under the same receipt ID without applying its effects", async () => {
    const f = fixture(), { POST } = await import("./route"); await POST(request(bounced()));
    const changed = bounced(); changed.data.to = ["other@example.invalid"];
    expect((await POST(request(changed))).status).toBe(409);
    expect(f.suppressed.has("other@example.invalid")).toBe(false);
  });
  it("fails safely when duplicate source verification cannot load its original", async () => {
    const f = fixture("lookup"), { POST } = await import("./route"); await POST(request(bounced()));
    const count = f.operations.length;
    expect((await POST(request(bounced()))).status).toBe(500);
    expect(f.operations.length).toBe(count);
  });
  it("blocks a tampered signature before database access", async () => {
    fixture(); const signed = request(bounced()), { POST } = await import("./route");
    const bad = new Request(signed.url, { method: "POST", headers: signed.headers, body: JSON.stringify({ ...bounced(), type: "email.complained" }) });
    expect((await POST(bad)).status).toBe(400); expect(admin).not.toHaveBeenCalled();
  });
  it("saves suppression before message bookkeeping and recomputes rates after message status", async () => {
    const f = fixture(), { POST } = await import("./route"); await POST(request(bounced()));
    expect(f.operations.map(x => typeof x === "string" ? x : "message")).toEqual(["suppression", "message", "deliverability"]);
  });
  it("does not let delivered replay downgrade bounce/complaint, or bounce downgrade complaint", async () => {
    const f = fixture(), { POST } = await import("./route");
    await POST(request({ type: "email.delivered", data: { email_id: "qa_message", to: "fictional@example.invalid" } }));
    const update = f.operations.find(x => typeof x !== "string").messageUpdate;
    expect(update).toContainEqual({ method: "or", args: ["status.is.null,status.not.in.(bounced,complained)"] });
    const b = fixture(); await POST(request(bounced()));
    expect(b.operations.find(x => typeof x !== "string").messageUpdate).toContainEqual({ method: "or", args: ["status.is.null,status.neq.complained"] });
  });
  it("leaves soft bounces out of permanent suppression", async () => {
    const f = fixture(), { POST } = await import("./route"); const event = bounced(); event.data.bounce_type = "Soft";
    expect((await POST(request(event))).status).toBe(200); expect(f.suppressed.size).toBe(0);
  });
});
