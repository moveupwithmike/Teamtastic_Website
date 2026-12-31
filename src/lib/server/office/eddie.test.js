// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";

vi.mock("server-only", () => ({}));

const getSupabaseAdmin = vi.fn();
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin: () => getSupabaseAdmin() }));

const createSalesResponseDraft = vi.fn();
const approveAndSendSalesResponse = vi.fn();
vi.mock("./sales-response", () => ({
  createSalesResponseDraft: (...args) => createSalesResponseDraft(...args),
  approveAndSendSalesResponse: (...args) => approveAndSendSalesResponse(...args),
}));

const USER = { id: "owner_1", email: "michael@teamtastic.com" };
const originalEnv = { ...process.env };

function baseTables(overrides = {}) {
  const tables = {
    daily_reports: { data: { report_date: "2026-09-05", summary: { leads: 2 }, transcript: "Two leads need attention." }, error: null },
    prospects: { data: [{ id: "p1", full_name: "Jordan Rivera", email: "jordan@example.com", status: "new", score: 88 }], error: null },
    leads: { data: [{ id: "l1", prospect_id: "p1", name: "Jordan Rivera", email: "jordan@example.com", lead_score: 88 }], error: null },
    tasks: { data: [], error: null },
    sales_response_drafts: { data: [], error: null },
    deals: { data: [], error: null },
    messages: { data: [], error: null },
    production_incidents: { data: [], error: null },
    marketing_recommendations: { data: [], error: null },
    growth_experiments: { data: [], error: null },
    marketing_asset_drafts: { data: [], error: null },
    advertising_campaign_controls: { data: [], error: null },
    system_config: { data: {
      advertising_master_enabled: false,
      advertising_safety_monitor_enabled: false,
      google_ads_write_enabled: false,
      meta_ads_write_enabled: false,
      google_ads_daily_cap_cents: 1500,
      meta_ads_daily_cap_cents: 1000,
      sales_reporting_since: null,
    }, error: null },
    production_record_classification_status: { data: [
      { record_type: "prospect", record_id: "p1", classification: "production", classified_at: null },
      { record_type: "lead", record_id: "l1", classification: "production", classified_at: null },
    ], error: null },
    launch_readiness_snapshots: { data: { status: "ready", blocker_count: 0, warning_count: 0, checks: [], created_at: "2026-09-05T12:00:00Z" }, error: null },
    protected_lead_searches: { data: [], error: null },
    apify_approved_sources: { data: [], error: null },
    agent_log: { data: null, error: null },
    ...overrides,
  };
  return { ...tables, ...Object.fromEntries(["prospects", "leads", "tasks", "deals", "bookings", "messages", "response_drafts"]
    .map(name => ["eddy_sales_" + name, tables[name === "response_drafts" ? "sales_response_drafts" : name]])) };
}

function modelResponse(input) {
  return Promise.resolve(new Response(JSON.stringify({
    content: [{ type: "tool_use", name: "respond_to_owner", input }],
  }), { status: 200, headers: { "content-type": "application/json" } }));
}

describe("Eddie conversation", () => {
  it("keeps research contacts outside the authoritative customer snapshot after adding read-only lookup", async () => {
    const id="6ce9661d-db77-4b4a-992e-7fe2af8d6a9f";
    const db=createSupabaseAdminMock({tables:baseTables({prospects:{data:[{id,full_name:"Ashley Kelly",status:"qualified",score:60}],error:null},production_record_classification_status:{data:[{record_type:"prospect",record_id:id,classification:"research_seed"}],error:null}})});
    const {collectEddieContext}=await import("./eddie");const context=await collectEddieContext(db);
    expect(context.prospects).toEqual([]);expect(context.open_tasks).toEqual([]);
  });

  it("finds a saved research contact without relying on the customer-only model snapshot", async () => {
    const id = "6ce9661d-db77-4b4a-992e-7fe2af8d6a9f";
    const db = createSupabaseAdminMock({ tables: baseTables({
      prospects: {data:[{id,full_name:"Ashley Kelly",job_title:"Workplace & Employee Experience Manager",company_id:null,status:"qualified",score:60}],error:null},
      production_record_classification_status: {data:[{record_id:id,record_type:"prospect",classification:"research_seed"}],error:null},
    }) });
    const fetchImpl = vi.fn(() => modelResponse({answer:"There is no Ashley in the contact sales system.",action_type:"none"}));
    const {askEddie}=await import("./eddie");
    const result=await askEddie({db,user:USER,messages:[{role:"user",content:"Can you find Ashley in the contact sales system?"}],fetchImpl});
    expect(result.message).toContain("Ashley Kelly");expect(result.message).toContain("Research contact");
    expect(result.pendingAction).toBeNull();expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("never forwards the CloudFit culture invention or model actions for a chat-only email preview", async () => {
    const db = createSupabaseAdminMock({ tables: baseTables() });
    const fetchImpl = vi.fn(() => modelResponse({ answer: "Subject: Hello\n\nHi Ashley,\nI came across CloudFit's focus on building strong team culture.", action_type: "create_task", title: "Unrequested task" }));
    const { askEddie } = await import("./eddie");
    const result = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Draft a short email for human review only for Ashley (prospect ID 6ce9661d-db77-4b4a-992e-7fe2af8d6a9f). Show it in chat only; do not save or send." }], fetchImpl });
    expect(result.message).not.toContain("building strong team culture");
    expect(result.pendingAction).toBeNull();expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("holds an unstructured generated email even when the model misclassifies it as another action", async () => {
    const db = createSupabaseAdminMock({ tables: baseTables() });
    const fetchImpl = vi.fn(() => modelResponse({ answer: "Subject: Hello\nHi Ashley,\nCloudFit prioritizes remote culture.", action_type: "create_task", title: "Unrequested task" }));
    const { askEddie } = await import("./eddie");
    const result = await askEddie({ db, user: USER, messages: [{ role: "user", content: "What needs attention?" }], fetchImpl });
    expect(result.message).not.toContain("prioritizes remote culture");expect(result.pendingAction).toBeNull();expect(result.message).toContain("approved brand library");
  });
  it("keeps explicitly requested saved-message display available without treating it as new generated copy", async () => {
    const db = createSupabaseAdminMock({ tables: baseTables() });
    const fetchImpl = vi.fn(() => modelResponse({ answer: "Subject: Existing reply\nHi Jordan,\nThanks for your message.", action_type: "none" }));
    const { askEddie } = await import("./eddie");
    const result = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Show the saved email reply." }], fetchImpl });
    expect(result.message).toContain("Subject: Existing reply");expect(result.pendingAction).toBeNull();expect(fetchImpl).toHaveBeenCalledOnce();
  });
  it("keeps normal Office questions available before the enrichment migration is published", async () => {
    const db = createSupabaseAdminMock({ tables: baseTables({ manual_apollo_enrichments: { data: null, error: { code: "42P01" } } }) });
    const fetchImpl = vi.fn((_url, _options) => modelResponse({ answer: "Your existing Office data is available.", action_type: "none" }));
    const { askEddie } = await import("./eddie");
    const result = await askEddie({ db, user: USER, messages: [{ role: "user", content: "What needs attention?" }], fetchImpl });
    expect(result.pendingAction).toBeNull();
    const request = JSON.parse(fetchImpl.mock.calls[0][1].body);
    const context = JSON.parse(request.system.split("SALES_ENGINE_DATA:\n")[1]);
    expect(context.manual_enrichment).toBeNull();
    expect(context.unavailable_sections).toContain("manual_enrichment");
  });

  it.each(["receipt_error", "receipt_throw"])("keeps a saved enrichment approval honest when history fails: %s", async mode => {
    let stored = null;
    const db = createSupabaseAdminMock({ tables: baseTables({
      system_config: { data: { master_enabled: true, manual_apollo_enrichment_enabled: false, manual_apollo_enrichment_credit_cost: 1, manual_apollo_enrichment_rate_verified_at: new Date(Date.now() - 1000).toISOString() }, error: null },
      apollo_candidates: ({ calls }) => {
        const candidate = { id: "candidate-1", first_name: "QA", job_title: "HR Director", company_name: "QA Company", status: "discovered", updated_at: "unchanged", discovery_query: { protected_search_id: "search-1" } };
        return { data: calls.some(c => c.method === "eq" && c.args[0] === "id") ? candidate : [candidate], error: null };
      },
      eddie_action_receipts: ({ calls }) => {
        const insert = calls.find(c => c.method === "insert");
        if (insert) {
          if (stored) return { data: null, error: { code: "23505" } };
          stored = insert.args[0]; return { data: null, error: null };
        }
        if (calls.some(c => c.method === "update")) {
          if (mode === "receipt_throw") throw Error("history unavailable");
          return { data: null, error: { message: "history unavailable" } };
        }
        return { data: stored, error: null };
      },
    }), rpc: { approve_manual_apollo_enrichment: { data: { id: "request-1", status: "approved" }, error: null } } });
    getSupabaseAdmin.mockReturnValue(db);
    const fetchImpl = vi.fn(() => modelResponse({ answer: "I can prepare one lookup.", action_type: "prepare_apollo_contact_enrichment", target_id: "candidate-1", max_credits: 1, business_purpose: "Owned QA test of a work contact; no outreach." }));
    const { askEddie, executeEddieAction } = await import("./eddie");
    const prepared = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Prepare one contact with a one-credit maximum." }], fetchImpl });
    expect(prepared.pendingAction.title).toBe("Approve one contact for enrichment");
    const result = await executeEddieAction({ db, user: USER, token: prepared.pendingAction.token });
    expect(result.message).toContain("Saved approval");
    expect(result.message).toContain("do not repeat the provider lookup");
    expect(result.history_recorded).toBe(false);
    await expect(executeEddieAction({ db, user: USER, token: prepared.pendingAction.token })).rejects.toMatchObject({ code: "manual_enrichment_action_uncertain" });
    expect(db.rpc.mock.calls.filter(([name]) => name === "approve_manual_apollo_enrichment")).toHaveLength(1);
  });

  it.each([undefined, 10])("does not repeat an unverified model claim of five results when its limit is %s", async (maxContacts) => {
    const db = createSupabaseAdminMock({ tables: baseTables({ system_config: { data: {
      master_enabled: true, eddie_apollo_search_enabled: true, eddie_apollo_search_max_contacts: 25,
    }, error: null } }) });
    const fetchImpl = vi.fn((_url, _options) => modelResponse({
      answer: "This search is limited to five results.", action_type: "prepare_apollo_search",
      audience_name: "US HR beta", business_purpose: "Controlled Teamtastic internal research test without outreach.",
      titles: ["HR Director"], industries: ["software"], seniorities: ["director"], locations: ["United States"],
      employee_min: 50, employee_max: 500, max_contacts: maxContacts,
    }));
    const { askEddie } = await import("./eddie");
    const result = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Prepare five candidates." }], fetchImpl });
    expect(result.message).not.toContain("limited to five");
    if (maxContacts === undefined) {
      expect(result.pendingAction).toBeNull();
      expect(result.message).toContain("No search was saved or run");
    } else expect(result.pendingAction.details).toContain("Maximum results: 10");
  });

  it("keeps saved search IDs and valid bounded JSON when marketing data exceeds the context budget", async () => {
    const db = createSupabaseAdminMock({ tables: baseTables({
      marketing_asset_drafts: { data: [{ id: "large-draft", draft_body: "x".repeat(40000) }], error: null },
      protected_lead_searches: { data: [{ id: "saved-beta-search", status: "approved", max_contacts: 5 }], error: null },
    }) });
    const fetchImpl = vi.fn((_url, _options) => modelResponse({ answer: "The saved beta search is available.", action_type: "none" }));
    const { askEddie } = await import("./eddie");
    await askEddie({ db, user: USER, messages: [{ role: "user", content: "Show my saved search." }], fetchImpl });
    const request = JSON.parse(fetchImpl.mock.calls[0][1].body);
    const serialized = request.system.split("SALES_ENGINE_DATA:\n")[1];
    const context = JSON.parse(serialized);
    expect(serialized.length).toBeLessThanOrEqual(36000);
    expect(context.lead_search.searches).toContainEqual(expect.objectContaining({ id: "saved-beta-search", max_contacts: 5 }));
    expect(context.omitted_context_sections).toContain("marketing_asset_drafts");
    expect(context.advertising_permissions.activation_master_switch).toBe(false);
  });

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv, VERCEL_OIDC_TOKEN: "oidc_test", SUPABASE_SERVICE_ROLE_KEY: "signing_test" };
    getSupabaseAdmin.mockReset();
    createSalesResponseDraft.mockReset();
    approveAndSendSalesResponse.mockReset();
  });

  afterEach(() => { process.env = { ...originalEnv }; });

  it.each(["fresh", "stale", "future", "invalid_date", "provider_error", "query_error", "wrong_account", "no_account", "missing"])("uses verified Google Ads report evidence for connection status: %s", async (mode) => {
    process.env.GOOGLE_ADS_CUSTOMER_ID = "685-140-9318";
    delete process.env.GOOGLE_ADS_DEVELOPER_TOKEN;
    const fetched = mode === "stale" ? new Date(Date.now()-72*3600000).toISOString()
      : mode === "future" ? new Date(Date.now()+3600000).toISOString()
      : mode === "invalid_date" ? "invalid" : new Date().toISOString();
    const snapshot = {platform:"google_ads",snapshot_date:new Date().toISOString().slice(0,10),fetched_at:fetched,error:mode==="provider_error"?"failed":null,metrics:{customer_id:mode==="wrong_account"?"9999999999":mode==="no_account"?undefined:"6851409318",campaigns:[]}};
    const db = createSupabaseAdminMock({tables:baseTables({marketing_performance_snapshots:{data:mode==="missing"?[]:[snapshot],error:mode==="query_error"?{message:"failed"}:null}})});
    const {collectEddieContext} = await import("./eddie");
    const context = await collectEddieContext(db);
    expect(context.marketing_connections.google_ads.read_only_reporting_connected).toBe(mode==="fresh");
    expect(context.marketing_connections.google_ads).toMatchObject({can_spend:false,can_change_campaigns:false});
  });

  it("keeps verified sales counts available when an optional marketing table is missing", async () => {
    const db = createSupabaseAdminMock({
      tables: baseTables({ marketing_recommendations: { data: null, error: { code: "42P01" } } }),
      rpc: { get_live_sales_totals: { data: { leads_30d: 4, bookings_30d: 2 }, error: null } },
    });
    const { collectEddieContext } = await import("./eddie");
    const context = await collectEddieContext(db);
    expect(context.sales_totals).toEqual({ leads_30d: 4, bookings_30d: 2 });
    expect(context.unavailable_sections).toContain("marketing_recommendations");
  });

  it("requires verified record classifications before returning sales data", async () => {
    const db = createSupabaseAdminMock({
      tables: baseTables({ production_record_classification_status: { data: null, error: { code: "42P01" } } }),
    });
    const { collectEddieContext } = await import("./eddie");
    await expect(collectEddieContext(db)).rejects.toThrow("sales_data_unavailable");
  });

  it("answers from bounded live context without preparing a write", async () => {
    const db = createSupabaseAdminMock({ tables: baseTables() });
    const fetchImpl = vi.fn((_url, _options) => modelResponse({ answer: "Jordan is the highest-scoring lead at 88.", action_type: "none" }));
    const { askEddie } = await import("./eddie");

    const result = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Who is hottest?" }], fetchImpl });

    expect(result).toEqual({ message: "Jordan is the highest-scoring lead at 88.", pendingAction: null });
    const request = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(request.tool_choice).toEqual({ type: "tool", name: "respond_to_owner" });
    expect(request.system).toContain("SALES_ENGINE_DATA");
    expect(request.system).toContain("Jordan Rivera");
  });

  it("keeps pre-baseline and non-production sales records out of Eddie's context", async () => {
    const db = createSupabaseAdminMock({ tables: baseTables({
      daily_reports: { data: { report_date: "2026-09-06", transcript: "Old fake pipeline report.", sent_at: "2026-09-06T12:00:00Z" }, error: null },
      prospects: { data: [
        { id: "p-old", full_name: "Old Test Prospect", created_at: "2026-09-06T12:00:00Z" },
        { id: "p-live", full_name: "New Live Prospect", created_at: "2026-09-07T16:01:00Z" },
      ], error: null },
      leads: { data: [
        { id: "l-test", prospect_id: "p-old", name: "Fake Lead", created_at: "2026-09-06T12:00:00Z", context: {} },
        { id: "l-live", prospect_id: "p-live", name: "Real Lead", created_at: "2026-09-07T16:02:00Z", context: {} },
      ], error: null },
      tasks: { data: [
        { id: "t-launch", title: "B2B launch readiness status", source: "launch_watchlist", created_at: "2026-09-07T16:03:00Z" },
        { id: "t-test", title: "Fake task", source: "eddie", created_at: "2026-09-07T16:03:00Z" },
      ], error: null },
      deals: { data: [
        { id: "d-test", title: "Fake deal", created_at: "2026-09-07T16:03:00Z" },
      ], error: null },
      system_config: { data: {
        advertising_master_enabled: false, advertising_safety_monitor_enabled: false,
        google_ads_write_enabled: false, meta_ads_write_enabled: false,
        google_ads_daily_cap_cents: 1500, meta_ads_daily_cap_cents: 1000,
        sales_reporting_since: "2026-09-07T16:00:00Z",
      }, error: null },
      production_record_classification_status: { data: [
        { record_type: "prospect", record_id: "p-old", classification: "test_qa", classified_at: "2026-09-07T16:00:00Z" },
        { record_type: "prospect", record_id: "p-live", classification: "production", classified_at: null },
        { record_type: "lead", record_id: "l-test", classification: "test_qa", classified_at: "2026-09-07T16:00:00Z" },
        { record_type: "lead", record_id: "l-live", classification: "production", classified_at: null },
        { record_type: "task", record_id: "t-launch", classification: "production", classified_at: null },
        { record_type: "task", record_id: "t-test", classification: "test_qa", classified_at: "2026-09-07T16:00:00Z" },
        { record_type: "deal", record_id: "d-test", classification: "certification", classified_at: null },
      ], error: null },
      launch_readiness_snapshots: { data: { status: "blocked", blocker_count: 1, warning_count: 0, checks: [{ key: "final_certification", blocking: true }] }, error: null },
    }) });
    const { collectEddieContext } = await import("./eddie");

    const context = await collectEddieContext(db);

    expect(context.reporting_baseline).toBe("2026-09-07T16:00:00Z");
    expect(context.latest_report).toBeNull();
    expect(context.prospects.map((row) => row.id)).toEqual(["p-live"]);
    expect(context.leads.map((row) => row.id)).toEqual(["l-live"]);
    expect(context.open_tasks).toEqual([]);
    expect(context.open_deals).toEqual([]);
    expect(context.launch_readiness).toMatchObject({ status: "blocked", blocker_count: 1 });
  });

  it("uses Vercel's runtime OIDC request token when no static gateway key exists", async () => {
    delete process.env.AI_GATEWAY_API_KEY;
    delete process.env.VERCEL_OIDC_TOKEN;
    const db = createSupabaseAdminMock({ tables: baseTables() });
    const fetchImpl = vi.fn((_url, options) => {
      expect(options.headers.authorization).toBe("Bearer runtime_oidc_test");
      return modelResponse({ answer: "Eddie is connected.", action_type: "none" });
    });
    const { askEddie } = await import("./eddie");

    await expect(askEddie({
      db,
      user: USER,
      messages: [{ role: "user", content: "Are you connected?" }],
      fetchImpl,
      gatewayToken: "runtime_oidc_test",
    })).resolves.toMatchObject({ message: "Eddie is connected." });
  });

  it("prepares but does not execute a task until the signed token is confirmed", async () => {
    const taskInserts = [];
    const receiptUpdates = [];
    let storedReceipt = null;
    const db = createSupabaseAdminMock({ tables: baseTables({
      prospects: ({ calls }) => calls.some((call) => call.method === "eq")
        ? { data: { id: "p1", full_name: "Jordan Rivera", email: "jordan@example.com", status: "new" }, error: null }
        : { data: [{ id: "p1", full_name: "Jordan Rivera", email: "jordan@example.com", status: "new", score: 88 }], error: null },
      tasks: ({ calls }) => {
        const insert = calls.find((call) => call.method === "insert");
        if (insert) {
          taskInserts.push(insert.args[0]);
          return { data: { id: "t1", ...insert.args[0] }, error: null };
        }
        return { data: [], error: null };
      },
      eddie_action_receipts: ({ calls }) => {
        const insert = calls.find((call) => call.method === "insert");
        if (insert) {
          if (storedReceipt) return { data: null, error: { code: "23505" } };
          storedReceipt = insert.args[0];
          return { data: null, error: null };
        }
        const update = calls.find((call) => call.method === "update");
        if (update) {
          receiptUpdates.push(update.args[0]);
          storedReceipt = { ...storedReceipt, ...update.args[0] };
          return { data: null, error: null };
        }
        return { data: storedReceipt, error: null };
      },
    }) });
    getSupabaseAdmin.mockReturnValue(db);
    const fetchImpl = vi.fn(() => modelResponse({
      answer: "I can prepare that follow-up.", action_type: "create_task", target_id: "p1",
      title: "Call Jordan", description: "Discuss the family game-show date.", priority: "high", due_at: "2026-09-06T14:00:00.000Z",
    }));
    const { askEddie, executeEddieAction } = await import("./eddie");

    const proposed = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Create a task to call Jordan tomorrow." }], fetchImpl });
    expect(proposed.pendingAction.title).toBe("Create a sales task");
    expect(taskInserts).toHaveLength(0);

    const completed = await executeEddieAction({ db, user: USER, token: proposed.pendingAction.token });
    expect(completed.message).toContain("I created the task");
    expect(taskInserts).toHaveLength(1);
    expect(taskInserts[0]).toMatchObject({ prospect_id: "p1", title: "Call Jordan", priority: "high", source: "eddie" });
    expect(receiptUpdates).toContainEqual(expect.objectContaining({ status: "completed" }));

    const replay = await executeEddieAction({ db, user: USER, token: proposed.pendingAction.token });
    expect(replay.replayed).toBe(true);
    expect(taskInserts).toHaveLength(1);
  });

  it("rejects a changed confirmation token before touching the database", async () => {
    const db = createSupabaseAdminMock({ tables: baseTables() });
    const { executeEddieAction } = await import("./eddie");
    await expect(executeEddieAction({ db, user: USER, token: "changed.signature" })).rejects.toMatchObject({ code: "invalid_confirmation" });
    expect(db.from).not.toHaveBeenCalled();
  });

  it("stops an email when the draft changed after the owner reviewed it", async () => {
    let directDraftReads = 0;
    const receiptUpdates = [];
    const db = createSupabaseAdminMock({ tables: baseTables({
      sales_response_drafts: ({ calls }) => {
        if (!calls.some((call) => call.method === "eq")) return { data: [], error: null };
        directDraftReads += 1;
        return { data: {
          id: "d1", recipient_email: "jordan@example.com", subject: "Your event",
          body_text: directDraftReads === 1 ? "Original reviewed body" : "Body changed later",
          status: "draft", updated_at: directDraftReads === 1 ? "2026-09-05T12:00:00Z" : "2026-09-05T12:01:00Z",
        }, error: null };
      },
      eddie_action_receipts: ({ calls }) => {
        const update = calls.find((call) => call.method === "update");
        if (update) receiptUpdates.push(update.args[0]);
        return { data: null, error: null };
      },
    }) });
    getSupabaseAdmin.mockReturnValue(db);
    const fetchImpl = vi.fn(() => modelResponse({ answer: "The draft is ready.", action_type: "send_response_draft", target_id: "d1" }));
    const { askEddie, executeEddieAction } = await import("./eddie");

    const proposed = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Send Jordan's existing draft." }], fetchImpl });
    await expect(executeEddieAction({ db, user: USER, token: proposed.pendingAction.token }))
      .rejects.toMatchObject({ code: "draft_changed_since_confirmation" });
    expect(approveAndSendSalesResponse).not.toHaveBeenCalled();
    expect(receiptUpdates).toContainEqual(expect.objectContaining({ status: "failed", error: "draft_changed_since_confirmation" }));
  });

  it("requires confirmation and never launches an approved advertising recommendation", async () => {
    const recommendation = {
      id: "r1", recommendation_type: "advertising", title: "Test family-reunion demand",
      target_customer: "Family reunion planners", occasion: "Family reunion",
      platform: "Google Ads — recommendation only", suggested_daily_budget_cents: 1500, test_days: 14,
      proposed_keywords: ["virtual family reunion games"], proposed_audience: "Active searchers",
      advertisement_text: "Bring the whole family together.", creative_brief: "A real family game moment.",
      landing_page: "/virtual-family-reunion-game-show", expected_result: "Establish a baseline.",
      reason: "The dedicated landing page is live.", evidence: {}, status: "approved", updated_at: "2026-09-05T12:00:00Z",
    };
    const assetInserts = [];
    let receipt = null;
    const db = createSupabaseAdminMock({ tables: baseTables({
      marketing_recommendations: ({ calls }) => {
        if (calls.some((call) => call.method === "update")) return { data: null, error: null };
        if (calls.some((call) => call.method === "eq")) return { data: recommendation, error: null };
        return { data: [recommendation], error: null };
      },
      marketing_asset_drafts: ({ calls }) => {
        const insert = calls.find((call) => call.method === "insert");
        if (!insert) return { data: [], error: null };
        assetInserts.push(insert.args[0]);
        return { data: { id: "a1", ...insert.args[0], status: "draft" }, error: null };
      },
      eddie_action_receipts: ({ calls }) => {
        const insert = calls.find((call) => call.method === "insert");
        if (insert) { receipt = insert.args[0]; return { data: null, error: null }; }
        const update = calls.find((call) => call.method === "update");
        if (update) receipt = { ...receipt, ...update.args[0] };
        return { data: receipt, error: null };
      },
    }) });
    getSupabaseAdmin.mockReturnValue(db);
    const fetchImpl = vi.fn(() => modelResponse({ answer: "I can prepare that campaign for review.", action_type: "prepare_ad_campaign", target_id: "r1" }));
    const { askEddie, executeEddieAction } = await import("./eddie");

    const proposed = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Prepare the approved family-reunion campaign." }], fetchImpl });
    expect(proposed.pendingAction.details.join(" ")).toContain("$15.00 per day");
    expect(assetInserts).toHaveLength(0);

    const completed = await executeEddieAction({ db, user: USER, token: proposed.pendingAction.token });
    expect(completed.message).toContain("Nothing was published, launched, or funded");
    expect(assetInserts).toHaveLength(1);
    expect(assetInserts[0]).toMatchObject({ draft_type: "advertising_campaign", recommendation_id: "r1" });
  });

  it("blocks campaign preparation until the owner approves the recommendation", async () => {
    const recommendation = {
      id: "r-proposed", recommendation_type: "advertising", title: "Proposed family campaign",
      target_customer: "Family reunion planners", occasion: "Family reunion",
      platform: "Google Ads — recommendation only", suggested_daily_budget_cents: 1500, test_days: 14,
      proposed_keywords: ["virtual family reunion games"], proposed_audience: "Active searchers",
      advertisement_text: "Bring the whole family together.", creative_brief: "A real family game moment.",
      landing_page: "/virtual-family-reunion-game-show", expected_result: "Establish a baseline.",
      reason: "Measure demand safely.", evidence: {}, status: "proposed", updated_at: "2026-09-05T12:00:00Z",
    };
    const assetInserts = [];
    const db = createSupabaseAdminMock({ tables: baseTables({
      marketing_recommendations: ({ calls }) => calls.some((call) => call.method === "eq")
        ? { data: recommendation, error: null }
        : { data: [recommendation], error: null },
      marketing_asset_drafts: ({ calls }) => {
        const insert = calls.find((call) => call.method === "insert");
        if (insert) assetInserts.push(insert.args[0]);
        return { data: [], error: null };
      },
    }) });
    const fetchImpl = vi.fn(() => modelResponse({ answer: "I can prepare that campaign.", action_type: "prepare_ad_campaign", target_id: "r-proposed" }));
    const { askEddie } = await import("./eddie");

    const result = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Prepare the proposed family campaign." }], fetchImpl });
    expect(result.pendingAction).toBeNull();
    expect(result.message).toContain("couldn't safely prepare that action");
    expect(assetInserts).toHaveLength(0);
  });

  it.each(["google_ads","meta_ads"].flatMap(platform => ["healthy", "completion_error", "completion_empty", "lost_before_confirmation", "lost_after_confirmation"].map(health=>[platform,health])))("checks safety before confirming and executing the mapped campaign: %s / %s", async (platform,health) => {
    process.env.GOOGLE_MARKETING_CLIENT_ID = "client";
    process.env.GOOGLE_MARKETING_CLIENT_SECRET = "secret";
    process.env.GOOGLE_MARKETING_REFRESH_TOKEN = "refresh";
    process.env.GOOGLE_ADS_CUSTOMER_ID = "1234567890";
    process.env.GOOGLE_ADS_DEVELOPER_TOKEN = "developer";
    Object.assign(process.env,{META_AD_ACCOUNT_ID:"111",META_MARKETING_ACCESS_TOKEN:"qa-token",META_GRAPH_API_VERSION:"v25.0"});
    const control = {
      id: "c1", platform, name: "Family Reunion Search",
      external_campaign_id: "222", external_budget_id: "333", status: "paused",
      daily_budget_cents: 1000, hard_daily_cap_cents: 1500, currency: "USD",
      time_zone: "America/New_York", write_enabled: true, auto_pause_at: null,
      spend_date: "2026-09-06", today_spend_cents: 0, updated_at: "2026-09-06T13:00:00Z",
    };
    const enabledConfig = {
      master_enabled:true, advertising_master_enabled: true, advertising_safety_monitor_enabled: true,
      google_ads_write_enabled: true, meta_ads_write_enabled: true,
      google_ads_daily_cap_cents: 1500, meta_ads_daily_cap_cents: 1500,
    };
    let receipt = null;
    const requests = [];
    const controlUpdates = [];
    const db = createSupabaseAdminMock({ tables: baseTables({
      advertising_campaign_controls: ({ calls }) => {
        const update = calls.find((call) => call.method === "update");
        if (update) {
          controlUpdates.push(update.args[0]);
          return { data: { ...control, ...update.args[0] }, error: null };
        }
        return calls.some((call) => call.method === "eq") ? { data: control, error: null } : { data: [control], error: null };
      },
      system_config: { data: enabledConfig, error: null },
      advertising_control_requests: ({ calls }) => {
        const insert = calls.find((call) => call.method === "insert");
        if (insert) { requests.push(insert.args[0]); return { data: { id: "q1" }, error: null }; }
        const completion=calls.find(call=>call.method==="update" && call.args[0].status==="completed");
        if(completion && health==="completion_error")return {data:null,error:{message:"injected"}};
        if(completion && health==="completion_empty")return {data:null,error:null};
        return { data: {id:"q1"}, error: null };
      },
      eddie_action_receipts: ({ calls }) => {
        const insert = calls.find((call) => call.method === "insert");
        if (insert) { receipt = insert.args[0]; return { data: null, error: null }; }
        const update = calls.find((call) => call.method === "update");
        if (update) receipt = { ...receipt, ...update.args[0] };
        return { data: receipt, error: null };
      },
    }) });
    getSupabaseAdmin.mockReturnValue(db);
    let metaStatus="PAUSED";
    const providerFetch = vi.fn((url,options) => {
      if(url.includes('facebook')){
        if(options.method==='POST'){metaStatus=options.body.get('status');return Promise.resolve(Response.json({success:true}));}
        const path=new URL(url).pathname;
        if(path.endsWith('/act_111'))return Promise.resolve(Response.json({id:'act_111',account_id:'111',account_status:1,currency:'USD',timezone_name:'America/New_York'}));
        if(path.endsWith('/222'))return Promise.resolve(Response.json({id:'222',account_id:'111',status:metaStatus}));
        if(path.endsWith('/adsets'))return Promise.resolve(Response.json({data:[{id:'333',account_id:'111',campaign_id:'222',status:'ACTIVE',daily_budget:'1000',end_time:nextEasternMidnight()}]}));
        return Promise.resolve(Response.json({data:[{spend:'0.00'}]}));
      }
      const body=url.includes("oauth2.googleapis.com")?{access_token:"access",scope:"https://www.googleapis.com/auth/adwords"}
        : url.includes("googleAds:search")?{results:[{customer:{id:"1234567890",currencyCode:"USD",timeZone:"America/New_York"},campaign:{id:"222",status:"PAUSED",campaignBudget:"customers/1234567890/campaignBudgets/333"},campaignBudget:{id:"333",amountMicros:"10000000",explicitlyShared:false,referenceCount:1},metrics:{costMicros:"0"}}]}
        :{results:[{resourceName:JSON.parse(options.body).operations[0].update.resourceName}]};
      return Promise.resolve(Response.json(body));
    });
    let safetyChecks = 0;
    db.rpc.mockImplementation(async (name) => {
      if (name !== "website_advertising_safety_readiness") return { data: null, error: null };
      safetyChecks++;
      return { data: { ready: ["healthy","completion_error","completion_empty"].includes(health) || (health === "lost_after_confirmation" && safetyChecks === 1), checked_at: new Date().toISOString() }, error: null };
    });
    const modelFetch = vi.fn(() => modelResponse({ answer: "I can turn that campaign on for today.", action_type: "set_ad_campaign_status", target_id: "c1", desired_status: "active" }));
    const { askEddie, executeEddieAction, nextEasternMidnight } = await import("./eddie");

    const proposed = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Turn on Google Search for today." }], fetchImpl: modelFetch });
    if (health === "lost_before_confirmation") {
      expect(proposed.pendingAction).toBeNull();
      expect(proposed.message).toContain("automatic safety schedule");
      expect(requests).toHaveLength(0);
      expect(providerFetch).not.toHaveBeenCalled();
      return;
    }
    expect(proposed.pendingAction.dangerous).toBe(true);
    expect(proposed.pendingAction.details.join(" ")).toContain("$10.00 per day");
    expect(proposed.pendingAction.details.join(" ")).toContain("$15.00 today");
    expect(requests).toHaveLength(0);

    if (health === "lost_after_confirmation") {
      await expect(executeEddieAction({db,user:USER,token:proposed.pendingAction.token,fetchImpl:providerFetch})).rejects.toMatchObject({code:"ad_safety_schedule_not_ready"});
      expect(requests).toHaveLength(0);
      expect(providerFetch).not.toHaveBeenCalled();
      return;
    }
    if(health.startsWith("completion_")){
      await expect(executeEddieAction({db,user:USER,token:proposed.pendingAction.token,fetchImpl:providerFetch})).rejects.toMatchObject({code:"ad_control_completion_unconfirmed"});
      expect(controlUpdates.at(-1)).toMatchObject({status:"paused",auto_pause_at:null});
      expect(providerFetch.mock.calls.some(([url,options])=>url.includes("facebook") ? options.method==="POST" && options.body.get("status")==="PAUSED" : url.includes("campaigns:mutate") && JSON.parse(options.body).operations[0].update.status==="PAUSED")).toBe(true);
      return;
    }
    const completed = await executeEddieAction({ db, user: USER, token: proposed.pendingAction.token, fetchImpl: providerFetch });
    expect(safetyChecks).toBe(2);
    expect(completed.message).toContain("turned on");
    expect(requests[0]).toMatchObject({ campaign_control_id: "c1", requested_status: "active", daily_budget_cents: 1000, hard_daily_cap_cents: 1500 });
    expect(controlUpdates).toContainEqual(expect.objectContaining({ status: "active", last_error: null }));
  });

  it("refuses to prepare an activation while the safety switches are locked", async () => {
    const control = {
      id: "c-locked", platform: "meta_ads", name: "Family Parties",
      external_campaign_id: "444", external_budget_id: "555", status: "paused",
      daily_budget_cents: 1000, hard_daily_cap_cents: 1000, write_enabled: false,
      spend_date: null, today_spend_cents: 0, updated_at: "2026-09-06T13:00:00Z",
    };
    const db = createSupabaseAdminMock({ tables: baseTables({
      advertising_campaign_controls: ({ calls }) => calls.some((call) => call.method === "eq") ? { data: control, error: null } : { data: [control], error: null },
    }) });
    const modelFetch = vi.fn(() => modelResponse({ answer: "I found the campaign.", action_type: "set_ad_campaign_status", target_id: "c-locked", desired_status: "active" }));
    const { askEddie } = await import("./eddie");

    const result = await askEddie({ db, user: USER, messages: [{ role: "user", content: "Turn on the Meta campaign." }], fetchImpl: modelFetch });
    expect(result.pendingAction).toBeNull();
    expect(result.message).toContain("activation is still locked");
  });

  it("computes the automatic stop at the next Eastern midnight", async () => {
    const { nextEasternMidnight } = await import("./eddie");
    expect(nextEasternMidnight(new Date("2026-09-06T14:00:00Z"))).toBe("2026-09-07T04:00:00.000Z");
    expect(nextEasternMidnight(new Date("2026-12-06T14:00:00Z"))).toBe("2026-12-07T05:00:00.000Z");
  });
});

it("keeps task totals independent of samples and blocks conflicting response drafts", async () => {
  const {collectEddieContext}=await import("./eddie");
  const db=createSupabaseAdminMock({tables:baseTables({
    tasks:{data:[{id:"current"}],count:42,error:null},
    sales_response_drafts:{data:[{lead_id:"l1",prospect_id:"hidden"}],error:null},
    production_record_classification_status:{data:[
      {record_type:"lead",record_id:"l1",classification:"production"},
      {record_type:"task",record_id:"current",classification:"production"},
      {record_type:"prospect",record_id:"hidden",classification:"test_qa"},
    ],error:null},
  })});
  const context=await collectEddieContext(db);
  expect(context.open_task_count).toBe(42);
  expect(context.open_tasks).toEqual([{id:"current"}]);
  expect(context.response_drafts).toEqual([]);
  expect(db.from).toHaveBeenCalledWith("eddy_sales_tasks");
});
