// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";

const getSupabaseAdmin = vi.fn();
vi.mock("@/lib/server/supabase-admin", () => ({
  getSupabaseAdmin: () => getSupabaseAdmin(),
}));

const captureServerEvent = vi.fn((..._args) => Promise.resolve());
vi.mock("@/lib/server/posthog", () => ({
  captureServerEvent: (...args) => captureServerEvent(...args),
}));

const VALID_SUBMISSION_ID = "11111111-1111-1111-1111-111111111111";

function leadPayload(overrides = {}) {
  return {
    submissionId: VALID_SUBMISSION_ID,
    source: "event_quiz",
    name: "Jordan Rivera",
    email: "jordan@example.com",
    vibe: "social",
    turnstileToken: "development-bypass",
    ...overrides,
  };
}

async function postLead(body, headers = {}) {
  const { POST } = await import("./route.js");
  const request = new Request("https://teamtastic.com/api/leads", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.5", ...headers },
    body: JSON.stringify(body),
  });
  return POST(request);
}

describe("lead capture", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
    delete process.env.TURNSTILE_SECRET_KEY; // enables the development-bypass path
    getSupabaseAdmin.mockReset();
    captureServerEvent.mockClear();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("rejects a payload with a missing email", async () => {
    const response = await postLead(leadPayload({ email: "" }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.code).toBe("VALIDATION_ERROR");
  });

  it("rejects valid JSON that is not a form object", async () => {
    for (const value of [null, [], "hello", 42]) {
      expect((await postLead(value)).status).toBe(400);
    }
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("strips caller-controlled test and delivery overrides", async () => {
    const supabase = createSupabaseAdminMock({ tables: { leads: { data: null, error: null } } });
    getSupabaseAdmin.mockReturnValue(supabase);
    expect((await postLead(leadPayload({ context: {
      synthetic_test: true, external_send: false, certification_id: "spoof", entry_point: "quiz", host_language: "forged",
    } }))).status).toBe(200);
    const query = supabase.from.mock.results.map(result => result.value).find(builder => builder.insert.mock.calls.length);
    expect(query.insert.mock.calls[0][0].context).toEqual({ entry_point: "quiz", entry_page: null, entry_referrer: null });
  });

  it("stores the validated host language on an Events planner inquiry", async () => {
    const db = createSupabaseAdminMock({ tables: { leads: { data: null, error: null } } });
    getSupabaseAdmin.mockReturnValue(db);
    expect((await postLead(leadPayload({ hostLanguage: "es", context: { host_language: "en" } }))).status).toBe(200);
    const inserted = db.from.mock.results.map(result => result.value).find(query => query.insert.mock.calls.length);
    expect(inserted.insert.mock.calls[0][0].context).toMatchObject({ host_language: "es" });
  });

  it("rejects unsupported host languages before persistence", async () => {
    const response = await postLead(leadPayload({ hostLanguage: "fr" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_HOST_LANGUAGE" });
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("rejects a payload with a source not in the allowed list", async () => {
    const response = await postLead(leadPayload({ source: "totally_made_up_source" }));
    expect(response.status).toBe(400);
  });

  it("saves a Starter Game Show inquiry with the requested date and exact headcount", async () => {
    const db = createSupabaseAdminMock({ tables: { leads: { data: null, error: null } } });
    getSupabaseAdmin.mockReturnValue(db);
    const response = await postLead(leadPayload({
      source: "virtual_team_building_money_page",
      packageInterest: "starter-game-show",
      teamSize: "20",
      preferredEventDate: "2026-12-17",
    }));
    expect(response.status).toBe(200);
    const insert = db.from.mock.results.map(result => result.value).find(query => query.insert.mock.calls.length);
    expect(insert.insert.mock.calls[0][0]).toMatchObject({
      package_interest: "starter-game-show",
      team_size: "20",
      preferred_event_date: "2026-12-17",
    });
  });

  it.each([{ teamSize: "21" }, { teamSize: "1.5" }, { preferredEventDate: "" }])("rejects ineligible Starter Game Show details %j", async overrides => {
    const response = await postLead(leadPayload({
      source: "virtual_team_building_money_page",
      packageInterest: "starter-game-show",
      teamSize: "20",
      preferredEventDate: "2026-12-17",
      ...overrides,
    }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_STARTER_GAME_SHOW" });
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("rejects when bot verification fails", async () => {
    const response = await postLead(leadPayload({ turnstileToken: "not-the-bypass-token" }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.code).toBe("BOT_VERIFICATION_FAILED");
  });

  it("never permits a development token without a production verification secret", async () => {
    process.env = { ...process.env, NODE_ENV: "production" };
    const response = await postLead(leadPayload());
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("BOT_VERIFICATION_FAILED");
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("verifies production intake before server persistence and ignores forged authority", async () => {
    process.env = { ...process.env, NODE_ENV: "production" };
    process.env.TURNSTILE_SECRET_KEY = "qa-provider-secret";
    const provider = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ success: true })));
    const db = createSupabaseAdminMock({ tables: { leads: { data: null, error: null } } });
    getSupabaseAdmin.mockImplementation(() => {
      expect(provider).toHaveBeenCalledOnce();
      return db;
    });
    try {
      const response = await postLead(leadPayload({ turnstileToken: "qa-verified-token", status: "converted", prospect_id: "forged", context: { synthetic_test: true, external_send: true } }));
      expect(response.status).toBe(200);
      const [url, request] = provider.mock.calls[0];
      expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
      if (!(request.body instanceof FormData)) throw new Error("Expected verification form");
      expect(request.body.get("response")).toBe("qa-verified-token");
      const insert = db.from.mock.results.map(result => result.value).find(query => query.insert.mock.calls.length);
      const row = insert.insert.mock.calls[0][0];
      expect(row.status).toBe("new");
      expect(row).not.toHaveProperty("prospect_id");
      expect(row.context).not.toHaveProperty("synthetic_test");
      expect(row.context).not.toHaveProperty("external_send");
    } finally {
      provider.mockRestore();
    }
  });

  it.each(["discover_free_game", "discover_live_host", "free_games_live_host", "live_host_enquiry", "public_qr_code_maker", "website", "game_recap", "event_closing_referral"])("validates legacy source %s before server saving", async source => {
    const db = createSupabaseAdminMock({ tables: { leads: { data: null, error: null } } });
    getSupabaseAdmin.mockReturnValue(db);
    expect((await postLead(leadPayload({source}))).status).toBe(200);
    expect(db.from).toHaveBeenCalledWith("leads");
  });

  it("routes a legacy app enquiry through real Website validation and a matching receipt", async () => {
    const db = createSupabaseAdminMock({ tables: { leads: { data: null, error: null } } });
    getSupabaseAdmin.mockReturnValue(db);
    const { POST: legacyPost } = await import("../marketing-intake/route.js");
    const response = await legacyPost(new Request("https://www.teamtastic.events/api/marketing-intake", {
      method:"POST", headers:{"content-type":"application/json",origin:"https://www.teamtastic.games"},
      body:JSON.stringify(leadPayload({source:"event_closing_referral",preferredEventDate:"2030-12-17"})),
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://www.teamtastic.games");
    expect(await response.json()).toMatchObject({success:true,submissionId:VALID_SUBMISSION_ID});
    const inserted=db.from.mock.results.map(result=>result.value).find(query=>query.insert.mock.calls.length).insert.mock.calls[0][0];
    expect(inserted).toMatchObject({lead_source:"event_closing_referral",preferred_event_date:"2030-12-17",status:"new"});
  });

  it("saves a Spanish host request received from the Games site", async () => {
    const db = createSupabaseAdminMock({ tables: { leads: { data: null, error: null } } });
    getSupabaseAdmin.mockReturnValue(db);
    const { POST: marketingPost } = await import("../marketing-intake/route.js");
    const response = await marketingPost(new Request("https://www.teamtastic.events/api/marketing-intake", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://www.teamtastic.games" },
      body: JSON.stringify(leadPayload({ source: "free_games_live_host", hostLanguage: "es" })),
    }));
    expect(response.status).toBe(200);
    const inserted = db.from.mock.results.map(result => result.value).find(query => query.insert.mock.calls.length);
    expect(inserted.insert.mock.calls[0][0]).toMatchObject({ lead_source: "free_games_live_host", context: { host_language: "es" } });
  });

  it("persists a new lead, fires the analytics event, and returns its recommendation", async () => {
    const supabase = createSupabaseAdminMock({
      tables: {
        leads: ({ calls }) => {
          if (calls.some((c) => c.method === "insert")) return { data: null, error: null };
          return { data: null, error: null }; // no existing row for this submissionId
        },
      },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postLead(leadPayload());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.submissionId).toBe(VALID_SUBMISSION_ID);
    expect(body.recommendation).toBeTruthy();

    const insertCall = supabase.from.mock.results
      .map((r) => r.value)
      .find((builder) => builder.insert.mock.calls.length > 0);
    expect(insertCall.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        submission_id: VALID_SUBMISSION_ID,
        email: "jordan@example.com",
        lead_source: "event_quiz",
        status: "new",
      }),
    );
    expect(captureServerEvent).toHaveBeenCalledWith(
      "lead_persisted",
      VALID_SUBMISSION_ID,
      expect.objectContaining({ source: "event_quiz" }),
    );
  });

  it("persists holiday scheduling and qualification details", async () => {
    const supabase = createSupabaseAdminMock({
      tables: { leads: ({ calls }) => calls.some((c) => c.method === "insert") ? { data: null, error: null } : { data: null, error: null } },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postLead(leadPayload({
      source: "holiday_party_money_page",
      preferredEventDate: "2026-12-10",
      alternateEventDate: "2026-12-11",
      timeZone: "America/New_York",
      preferredTime: "afternoon",
      budgetRange: "2500-5000",
      packageInterest: "custom-year-in-review",
      decisionTimeline: "this-week",
      phone: "+1 555 010 0199",
    }));

    expect(response.status).toBe(200);
    const insertCall = supabase.from.mock.results.map((r) => r.value).find((builder) => builder.insert.mock.calls.length > 0);
    expect(insertCall.insert).toHaveBeenCalledWith(expect.objectContaining({
      preferred_event_date: "2026-12-10",
      alternate_event_date: "2026-12-11",
      event_timezone: "America/New_York",
      budget_range: "2500-5000",
      decision_timeline: "this-week",
      phone: "+1 555 010 0199",
    }));
  });

  it("rejects impossible, truncated, and reversed event dates before saving", async () => {
    for (const dates of [
      { preferredEventDate: "2026-02-30" },
      { preferredEventDate: "2026-12-17-extra" },
      { preferredEventDate: "2026-12-17", alternateEventDate: "2026-12-16" },
    ]) {
      expect((await postLead(leadPayload(dates))).status).toBe(400);
    }
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("stores a family inquiry as a private audience without inventing a company", async () => {
    const supabase = createSupabaseAdminMock({
      tables: { leads: ({ calls }) => calls.some((c) => c.method === "insert") ? { data: null, error: null } : { data: null, error: null } },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postLead(leadPayload({
      source: "michael_family_concierge",
      company: "Fake Incorporated",
      groupName: "The Rivera Family",
      email: "jordan-family@example.com",
    }));

    expect(response.status).toBe(200);
    const insertCall = supabase.from.mock.results.map((r) => r.value).find((builder) => builder.insert.mock.calls.length > 0);
    expect(insertCall.insert).toHaveBeenCalledWith(expect.objectContaining({
      audience_type: "family",
      group_name: "The Rivera Family",
      company: null,
    }));
  });

  it("stores a trivia-starter signup as a private-family lead without the submitted memory", async () => {
    const supabase = createSupabaseAdminMock({
      tables: { leads: ({ calls }) => calls.some((c) => c.method === "insert") ? { data: null, error: null } : { data: null, error: null } },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postLead(leadPayload({
      source: "family_trivia_starter",
      occasion: "reunion",
      teamSize: "10-25",
      company: "Must Not Persist",
      context: {
        entry_point: "family_trivia_starter",
        age_range: "three or more generations",
        memory_provided: true,
        private_memory_stored: false,
      },
    }));

    expect(response.status).toBe(200);
    const insertCall = supabase.from.mock.results.map((result) => result.value).find((builder) => builder.insert.mock.calls.length > 0);
    const inserted = insertCall.insert.mock.calls[0][0];
    expect(inserted).toMatchObject({
      audience_type: "family",
      lead_source: "family_trivia_starter",
      company: null,
      occasion: "reunion",
      team_size: "10-25",
    });
    expect(JSON.stringify(inserted.context)).not.toContain("Must Not Persist");
  });

  it("persists theme-page attribution for CRM follow-up", async () => {
    const supabase = createSupabaseAdminMock({
      tables: { leads: ({ calls }) => calls.some((c) => c.method === "insert") ? { data: null, error: null } : { data: null, error: null } },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postLead(leadPayload({
      source: "theme_halloween",
      occasion: "social-hour",
      teamSize: "15-50",
      landingPage: "/themes/halloween/",
      context: { entry_point: "theme_halloween_inline" },
    }));

    expect(response.status).toBe(200);
    const insertCall = supabase.from.mock.results.map((r) => r.value).find((builder) => builder.insert.mock.calls.length > 0);
    expect(insertCall.insert).toHaveBeenCalledWith(expect.objectContaining({
      lead_source: "theme_halloween",
      occasion: "social-hour",
      team_size: "15-50",
      landing_page: "/themes/halloween/",
    }));
    const inserted = insertCall.insert.mock.calls[0][0];
    expect(inserted.context).toMatchObject({ entry_point: "theme_halloween_inline" });
  });

  it("treats a resubmitted submissionId as a no-op duplicate instead of erroring", async () => {
    const supabase = createSupabaseAdminMock({
      tables: {
        leads: () => ({ data: { submission_id: VALID_SUBMISSION_ID, recommendation_key: "competitive" }, error: null }),
      },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postLead(leadPayload());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.duplicate).toBe(true);
    expect(captureServerEvent).not.toHaveBeenCalled();
  });

  it("returns a retryable 503 when the database is unavailable", async () => {
    const supabase = createSupabaseAdminMock({
      tables: {
        leads: () => {
          throw new Error("connection refused");
        },
      },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const response = await postLead(leadPayload({ email: "outage@example.com" }));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.code).toBe("LEAD_SERVICE_UNAVAILABLE");
    expect(body.retryable).toBe(true);
  });

  it("rate-limits repeated submissions from the same IP and email", async () => {
    const supabase = createSupabaseAdminMock({
      tables: { leads: () => ({ data: null, error: null }) },
    });
    getSupabaseAdmin.mockReturnValue(supabase);

    const email = `ratelimit-${Date.now()}@example.com`;
    let last;
    for (let i = 0; i < 6; i += 1) {
      last = await postLead(
        leadPayload({ email, submissionId: `1111111${i}-1111-1111-1111-11111111111${i}` }),
      );
    }
    expect(last.status).toBe(429);
  });

  it("rejects malformed and oversized JSON payloads", async () => {
    const { POST } = await import("./route.js");
    const malformed = await POST(new Request("https://teamtastic.com/api/leads", { method: "POST", body: "{" }));
    expect(malformed.status).toBe(400);
    const oversized = await postLead(leadPayload({ context: { text: "x".repeat(26_000) } }));
    expect(oversized.status).toBe(413);
  });

  it("treats a unique-conflict insert as an idempotent duplicate", async () => {
    const supabase = createSupabaseAdminMock({ tables: { leads: ({ calls }) => calls.some(c => c.method === "insert")
      ? { data: null, error: { code: "23505" } }
      : { data: null, error: null } } });
    getSupabaseAdmin.mockReturnValue(supabase);
    const response = await postLead(leadPayload({ email: "conflict@example.com" }));
    expect(await response.json()).toMatchObject({ success: true, duplicate: true });
  });

  it("keeps a persisted lead successful when analytics fails", async () => {
    captureServerEvent.mockRejectedValueOnce(Object.assign(new Error("analytics down"), { code: "DOWN" }));
    getSupabaseAdmin.mockReturnValue(createSupabaseAdminMock({ tables: { leads: { data: null, error: null } } }));
    const response = await postLead(leadPayload({ email: "analytics-failure@example.com" }));
    expect(response.status).toBe(200);
  });
});
