// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";

const getSupabaseAdmin = vi.fn();
const sendViaResend = vi.fn();
const redirect = vi.fn((path) => { throw new Error(`REDIRECT:${path}`); });

vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => getSupabaseAdmin() }));
vi.mock("@/lib/server/office-auth", () => ({ requireOfficeUser: () => Promise.resolve({ email: "owner@example.com" }) }));
vi.mock("@/lib/server/email", () => ({ sendViaResend: (...args) => sendViaResend(...args) }));
vi.mock("next/navigation", () => ({ redirect: (path) => redirect(path) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const formData = (entries) => ({ get: (key) => entries[key] ?? null });

describe("approveAndSendProposal", () => {
  beforeEach(() => {
    // Keep the dated proposal fixtures future-facing without changing expiry rules.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T12:00:00Z"));
    vi.resetModules();
    getSupabaseAdmin.mockReset();
    sendViaResend.mockReset();
    redirect.mockClear();
    process.env.RESEND_API_KEY = "test-key";
    process.env.RESEND_FROM_EMAIL = "hello@example.com";
  });

  afterEach(() => { vi.useRealTimers(); });

  it("uses the shared email helper with a stable proposal idempotency key", async () => {
    const proposal = { id: "proposal_1", prospect_id: "prospect_1", recipient_email: "buyer@example.com", status: "draft" };
    const db = createSupabaseAdminMock({
      tables: {
        proposals: ({ calls }) => calls.some((call) => call.method === "select" && call.args[0] === "id")
          ? { data: { id: "proposal_1" }, error: null }
          : calls.some((call) => call.method === "update")
          ? { data: null, error: null }
          : { data: proposal, error: null },
        agent_log: () => ({ data: null, error: null }),
      },
      rpc: { finalize_proposal_send: () => ({ data: { finalized: true }, error: null }) },
    });
    getSupabaseAdmin.mockReturnValue(db);
    sendViaResend.mockResolvedValue({ reserved: true, sent: true, providerMessageId: "msg_1", reason: null });
    const { approveAndSendProposal } = await import("./proposals");

    await expect(approveAndSendProposal(formData({ id: "proposal_1", subject: "Proposal", body_text: "Details" })))
      .rejects.toThrow("REDIRECT:/office?success=proposal_sent");
    expect(sendViaResend).toHaveBeenCalledWith(db, expect.objectContaining({
      messageType: "proposal",
      recipient: "buyer@example.com",
      idempotencyKey: "proposal/proposal_1",
    }));
    expect(db.rpc).toHaveBeenCalledWith("finalize_proposal_send", expect.objectContaining({ p_provider_message_id: "msg_1" }));
  });

  it("restores the proposal to draft when reservation is blocked", async () => {
    const updates = [];
    const db = createSupabaseAdminMock({
      tables: {
        proposals: ({ calls }) => {
          const update = calls.find((call) => call.method === "update");
          if (update) {
            updates.push(update.args[0]);
            return calls.some((call) => call.method === "select") ? { data: { id: "proposal_1" }, error: null } : { data: null, error: null };
          }
          return { data: { id: "proposal_1", prospect_id: "p1", recipient_email: "buyer@example.com", status: "draft" }, error: null };
        },
        agent_log: () => ({ data: null, error: null }),
      },
    });
    getSupabaseAdmin.mockReturnValue(db);
    sendViaResend.mockResolvedValue({ reserved: false, sent: false, providerMessageId: null, reason: "daily_cap" });
    const { approveAndSendProposal } = await import("./proposals");

    await expect(approveAndSendProposal(formData({ id: "proposal_1", subject: "Proposal", body_text: "Details" })))
      .rejects.toThrow("REDIRECT:/office?error=proposal_send_blocked");
    expect(updates).toContainEqual({ status: "draft", last_error: "daily_cap" });
  });

  it("rejects an archived or stale call without submitting an outcome", async () => {
    const db = createSupabaseAdminMock({ tables: { eddy_pending_call_outcomes: () => ({ data: null, error: null }) } });
    getSupabaseAdmin.mockReturnValue(db);
    const { recordCallOutcome } = await import("./proposals");
    await expect(recordCallOutcome(formData({ booking_id: "old", outcome: "qualified" })))
      .rejects.toThrow("REDIRECT:/office?error=call_outcome_failed");
    expect(db.rpc).not.toHaveBeenCalled();
    expect(sendViaResend).not.toHaveBeenCalled();
  });

  it("records a successful post-call outcome", async () => {
    const db = createSupabaseAdminMock({
      tables: {
        agent_log: () => ({ data: null, error: null }),
        eddy_pending_call_outcomes: () => ({ data: { id: "book_1" }, error: null }),
      },
      rpc: { apply_post_call_outcome: () => ({ data: { updated: true }, error: null }) },
    });
    getSupabaseAdmin.mockReturnValue(db);
    const { recordCallOutcome } = await import("./proposals");

    await expect(recordCallOutcome(formData({ booking_id: "book_1", outcome: "qualified", budget: "2500", package_name: "Hosted" })))
      .rejects.toThrow("REDIRECT:/office?success=outcome_saved");
    expect(db.rpc).toHaveBeenCalledWith("apply_post_call_outcome", expect.objectContaining({ p_booking_id: "book_1", p_budget_amount: 2500 }));
  });

  it("creates a proposal and its tokenized payment request", async () => {
    const inserts = {};
    const db = createSupabaseAdminMock({ tables: {
      deals: () => ({ data: { id: "deal_1", prospect_id: "prospect_1", prospects: { email: "buyer@example.com", full_name: "Jamie Buyer" } }, error: null }),
      leads: () => ({ data: null, error: null }),
      event_capacity_holds: () => ({ data: null, error: null }),
      proposals: ({ calls }) => { const insert = calls.find(c => c.method === "insert"); if (insert) inserts.proposal = insert.args[0]; return { data: { id: "proposal_1" }, error: null }; },
      payment_requests: ({ calls }) => { inserts.payment = calls.find(c => c.method === "insert")?.args[0]; return { data: {id:"pr_1"}, error: null }; },
      agent_log: () => ({ data: null, error: null }),
    } });
    getSupabaseAdmin.mockReturnValue(db);
    const { createProposal } = await import("./proposals");

    await expect(createProposal(formData({ deal_id: "deal_1", package_name: "Holiday Party", price: "1250", expires_on: "2026-12-01" })))
      .rejects.toThrow("REDIRECT:/office?success=proposal_drafted");
    expect(inserts.proposal).toMatchObject({ recipient_email: "buyer@example.com", price: 1250 });
    expect(inserts.payment).toMatchObject({ proposal_id: "proposal_1", amount_due_now_cents: 125000, status: "active" });
    expect(inserts.payment.public_token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("allows a dated holiday proposal when an active capacity hold exists", async () => {
    const proposals = [];
    const db = createSupabaseAdminMock({ tables: {
      deals: () => ({ data: { id: "deal_1", prospect_id: "prospect_1", prospects: { email: "buyer@example.com", full_name: "Jamie Buyer" } }, error: null }),
      leads: () => ({ data: { id: "lead_1", preferred_event_date: "2026-12-10" }, error: null }),
      event_capacity_holds: () => ({ data: { id: "hold_1" }, error: null }),
      proposals: ({ calls }) => {
        const insert = calls.find((call) => call.method === "insert");
        if (insert) proposals.push(insert.args[0]);
        return { data: { id: "proposal_1" }, error: null };
      },
      payment_requests: () => ({ data: {id:"pr_1"}, error: null }),
      agent_log: () => ({ data: null, error: null }),
    } });
    getSupabaseAdmin.mockReturnValue(db);
    const { createProposal } = await import("./proposals");

    await expect(createProposal(formData({
      deal_id: "deal_1",
      package_name: "Holiday Party",
      price: "1250",
      expires_on: "2026-12-01",
      subject: "Custom holiday proposal",
      body_text: "Custom approved terms",
    }))).rejects.toThrow("REDIRECT:/office?success=proposal_drafted");
    expect(proposals[0]).toMatchObject({
      subject: "Custom holiday proposal",
      body_text: "Custom approved terms",
      metadata: expect.objectContaining({ template_version: "office-custom-v1" }),
    });
  });

  it("reconciles a provider-accepted proposal send", async () => {
    const db = createSupabaseAdminMock({
      tables: {
        proposals: () => ({ data: { id: "proposal_1", prospect_id: "prospect_1", status: "reconcile_required", provider_message_id: "msg_1", subject: "Proposal", body_text: "Details", send_attempted_at: "2026-01-01T00:00:00Z" }, error: null }),
        agent_log: () => ({ data: null, error: null }),
      },
      rpc: { finalize_proposal_send: () => ({ data: { finalized: true }, error: null }) },
    });
    getSupabaseAdmin.mockReturnValue(db);
    process.env.RESEND_FROM_EMAIL = "hello@example.com";
    const { reconcileProposalSend } = await import("./proposals");

    await expect(reconcileProposalSend(formData({ id: "proposal_1" })))
      .rejects.toThrow("REDIRECT:/office?success=proposal_reconciled");
    expect(sendViaResend).not.toHaveBeenCalled();
    expect(db.rpc).toHaveBeenCalledWith("finalize_proposal_send", expect.objectContaining({ p_subject: "Proposal", p_body_text: "Details", p_provider_message_id: "msg_1" }));
  });

  it("preserves an accepted receipt and inserts an owner recovery task when history fails", async () => {
    const updates = [], taskCalls = [];
    const db = createSupabaseAdminMock({ tables: {
      proposals: ({ calls }) => {
        const update = calls.find(c => c.method === "update");
        if (update) { updates.push(update.args[0]); return { data: { id: "proposal_1" }, error: null }; }
        return { data: { id: "proposal_1", prospect_id: "p1", recipient_email: "buyer@example.com", status: "draft" }, error: null };
      },
      tasks: ({ calls }) => { taskCalls.push(...calls); return { data: null, error: null }; },
      agent_log: () => ({ data: null, error: null }),
    }, rpc: { finalize_proposal_send: () => ({ data: null, error: { message: "history unavailable" } }) } });
    getSupabaseAdmin.mockReturnValue(db);
    sendViaResend.mockResolvedValue({ reserved: true, sent: true, providerMessageId: "accepted_1" });
    const { approveAndSendProposal } = await import("./proposals");
    await expect(approveAndSendProposal(formData({ id: "proposal_1", subject: "Proposal", body_text: "Details" })))
      .rejects.toThrow("REDIRECT:/office?error=proposal_send_failed");
    expect(updates).toContainEqual(expect.objectContaining({ status: "reconcile_required", provider_message_id: "accepted_1" }));
    expect(taskCalls).toContainEqual(expect.objectContaining({ method: "insert", args: [expect.objectContaining({ source: "proposal_reconciliation", fingerprint: "proposal:reconcile:proposal_1", description: expect.stringContaining("without resending") })] }));
    expect(taskCalls.some(c => c.method === "upsert")).toBe(false);
    expect(sendViaResend).toHaveBeenCalledTimes(1);
  });
});

describe('proposal journey failure boundaries',()=>{
 beforeEach(()=>{vi.resetModules();getSupabaseAdmin.mockReset();});
 it.each(['lead_read','hold_read','missing_proposal','missing_payment','bad_date','past_date'])('cannot report a usable proposal after %s',async mode=>{
  const writes=[];
  const db=createSupabaseAdminMock({tables:{
   deals:{data:{id:'d',prospect_id:'p',prospects:{email:'qa@example.invalid',full_name:'EDDY QA'}},error:null},
   leads:{data:null,error:mode==='lead_read'?{code:'08006'}:null},
   event_capacity_holds:{data:null,error:mode==='hold_read'?{code:'08006'}:null},
   proposals:({calls})=>{const ins=calls.find(c=>c.method==='insert');if(ins)writes.push(ins.args[0]);return {data:mode==='missing_proposal'?null:{id:'q'},error:null};},
   payment_requests:{data:mode==='missing_payment'?null:{id:'pr'},error:null},agent_log:{data:null,error:null}
  }});getSupabaseAdmin.mockReturnValue(db);
  const {createProposal}=await import('./proposals');
  await expect(createProposal(formData({deal_id:'d',package_name:'EDDY QA',price:'1000',expires_on:mode==='bad_date'?'2099-02-30':mode==='past_date'?'2000-01-01':'2099-12-01'}))).rejects.toThrow(/REDIRECT:.*error=/);
  if(['lead_read','hold_read','bad_date','past_date'].includes(mode))expect(writes).toHaveLength(0);
 });
});
