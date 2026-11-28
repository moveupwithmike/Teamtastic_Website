import assert from "node:assert/strict";
import { createEmailCertificationHandler } from "../functions/run-email-certification/index.ts";
import type { serviceClient } from "../functions/_shared/runtime.ts";

const certificationId = "f0ad80d1-cf36-468b-bd51-8fcf08de2466";
function setup(options: { authorized?: boolean; verified?: boolean; mailbox?: string } = {}) {
  const sent: Record<string, unknown>[] = [];
  const audit: Record<string, unknown>[] = [];
  const db = { from: (table: string) => {
    const query = {
      select: () => query, eq: () => query, in: () => query,
      maybeSingle: () => Promise.resolve({ data: { id: certificationId, status: "running", started_at: "2026-11-21T20:58:00Z" }, error: null }),
      single: () => Promise.resolve({ data: { prospecting_from_email: "Michael <michael@tryteamtastic.com>" }, error: null }),
      insert: (row: Record<string, unknown>) => { assert.equal(table, "agent_log"); audit.push(row); return Promise.resolve({ error: null }); },
    }; return query;
  } };
  const handler = createEmailCertificationHandler({
    authorizeServiceRole: () => Promise.resolve(options.authorized !== false),
    serviceClient: () => db as unknown as ReturnType<typeof serviceClient>,
    env: () => "test-server-secret",
    fetch: ((url: string | URL | Request) => {
      const path = String(url);
      let body: unknown;
      if (path.includes("resend.com/domains")) body = { data: [{ name: "tryteamtastic.com", status: options.verified === false ? "pending" : "verified" }] };
      else if (path.includes("oauth2")) body = { access_token: "test-access-token" };
      else if (path.endsWith("/profile")) body = { emailAddress: options.mailbox || "michael@tryteamtastic.com" };
      else if (path.includes("messages?")) body = { messages: [{ id: "controlled-reply" }] };
      else body = { snippet: "Launch test received. Controlled owner verification." };
      return Promise.resolve(Response.json(body));
    }) as typeof fetch,
    sendViaResend: (_db, message) => {
      sent.push(message);
      return Promise.resolve({ sent: true, reserved: true, providerMessageId: "controlled-provider-id", reason: null, status: 200 });
    },
  });
  const request = (operation: string) => handler(new Request("https://example.invalid/certify", {
    method: "POST", body: JSON.stringify({ certificationId, operation, to: "customer@example.invalid", from: "attacker@example.invalid", text: "arbitrary" }),
  }));
  return { sent, audit, request };
}
Deno.test("owner inbox certification rejects unauthenticated requests without sending", async () => {
  const test = setup({ authorized: false });
  assert.equal((await test.request("owner_inbox_send")).status, 403);
  assert.equal(test.sent.length, 0);
});
Deno.test("owner inbox certification cannot become an arbitrary mail relay", async () => {
  const test = setup();
  assert.equal((await test.request("owner_inbox_send")).status, 200);
  assert.equal(test.sent[0].to, "accendollc@gmail.com");
  assert.equal(test.sent[0].reply_to, "michael@tryteamtastic.com");
  assert.equal(test.sent[0].subject, "Teamtastic launch test");
  assert.equal(test.sent[0].messageType, "internal_notification");
  assert.equal(test.audit.length, 1);
});
Deno.test("owner inbox certification refuses an unverified sender domain", async () => {
  const test = setup({ verified: false });
  assert.equal((await test.request("owner_inbox_send")).status, 409);
  assert.equal(test.sent.length, 0);
});
Deno.test("reply evidence requires the expected monitored mailbox", async () => {
  const wrong = setup({ mailbox: "another@example.invalid" });
  assert.equal((await wrong.request("owner_reply_check")).status, 409);
  assert.equal(wrong.audit.length, 0);
  const correct = setup();
  const result = await correct.request("owner_reply_check");
  assert.equal((await result.json()).reply_received, true);
  assert.equal(correct.sent.length, 0);
});

for (const recordFails of [false, true]) {
  Deno.test(`certification provider acceptance ${recordFails ? 'reports an unrecorded receipt' : 'records the receipt without claiming delivery'}`, async () => {
    const receipts: Record<string, unknown>[] = [];
    const query = { select: () => query, eq: () => query, in: () => query,
      maybeSingle: () => Promise.resolve({ data: { id: certificationId, status: 'running' }, error: null }) };
    const handler = createEmailCertificationHandler({
      authorizeServiceRole: () => Promise.resolve(true),
      serviceClient: () => ({ from: () => query, rpc: (name: string, args: Record<string, unknown>) => {
        assert.equal(name, 'record_email_delivery_evidence'); receipts.push(args);
        return Promise.resolve({ error: recordFails ? { message: 'private persistence failure' } : null });
      } }) as unknown as ReturnType<typeof serviceClient>,
      env: (name) => ({ INTERNAL_NOTIFICATION_EMAIL: 'qa@tryteamtastic.com', RESEND_FROM_EMAIL: 'Teamtastic <qa@tryteamtastic.com>', RESEND_API_KEY: 'simulated-key' }[name]),
      fetch: (() => Promise.resolve(Response.json({ data: [{ name: 'tryteamtastic.com', status: 'verified' }] }))) as typeof fetch,
      sendViaResend: () => Promise.resolve({ sent: true, reserved: true, providerMessageId: 'simulated-receipt', reason: null, status: 200 }),
    });
    const result = await handler(new Request('https://example.invalid', { method: 'POST', body: JSON.stringify({ certificationId, executionId: 'qa-execution' }) }));
    assert.equal(result.status, recordFails ? 500 : 200);
    const body = await result.json();
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].p_evidence_stage, 'api_accepted');
    assert.equal(body.reason, recordFails ? 'acceptance_evidence_failed' : undefined);
    assert.equal(JSON.stringify(body).includes('private persistence failure'), false);
  });
}
