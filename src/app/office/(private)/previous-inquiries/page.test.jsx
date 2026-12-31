// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { loadPreviousInquiries } from "@/lib/server/office/previous-inquiries";
import Page from "./page";
import Summary from "./summary";

const { requireOfficeUser, getSupabaseAdmin } = vi.hoisted(() => ({
  requireOfficeUser: vi.fn(), getSupabaseAdmin: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw Error("Private"); } }));
vi.mock("@/lib/server/office-auth", () => ({ requireOfficeUser }));
vi.mock("@/lib/server/supabase-admin", () => ({ getSupabaseAdmin }));

const owner = "owner@example.test";
const first = "2026-11-15T02:00:00Z";
const reviewed = "2026-12-20T17:00:00Z";
const archived = "previous_inquiry";
function fixture() {
  const people = Array.from({ length: 7 }, (_, i) => ({ id: "p" + i, full_name: "Person " + i }));
  const deals = people.map(({ id }, i) => ({
    id: "d" + i, prospect_id: id, review: {
      category: archived, confidence: i < 2 ? "high" : i === 6 ? "unverified" : "probable",
      reviewed_at: reviewed, outreach_approved: false, basis: "Evidence " + i, appointment_declined: i === 1,
    },
  }));
  const forms = Array.from({ length: 10 }, (_, i) => ({
    id: "l" + i, prospect_id: "p" + (i % 7), company: "Company " + (i % 7),
    lead_source: "event_quiz", created_at: first,
  }));
  const calls = [{ id: "b1", prospect_id: "p1", status: "confirmed", starts_at: "2026-11-16T13:00:00Z" }];
  return {
    prospects: people, deals, leads: forms, bookings: calls,
    messages: [
      { prospect_id: "p0", direction: "inbound", received_at: "2026-11-20T13:00:00Z", subject: "Planning request", body_text: "Private body" },
      { prospect_id: "p0", message_type: "internal_notification", sent_at: first, subject: "Private internal subject" },
      { prospect_id: "p0", direction: "inbound", received_at: "2026-12-25T13:00:00Z", subject: "Later activity" },
    ],
    deal_stage_history: deals.map(deal => ({ deal_id: deal.id, to_stage: archived, entered_at: reviewed })),
    production_record_classification_status: Object.entries({ prospect: people, deal: deals, lead: forms, booking: calls })
      .flatMap(([record_type, records]) => records.map(row => ({ record_type, record_id: row.id }))),
  };
}

function database(data = fixture(), truncated = "") {
  const queries = [];
  const tables = Object.fromEntries(Object.entries(data).map(([table, records]) => [table, ({ calls }) => {
    queries.push({ table, calls });
    return { data: records, error: null, count: records.length + Number(truncated === table) };
  }]));
  const db = createSupabaseAdminMock({ tables });
  getSupabaseAdmin.mockReturnValue(db);
  return { db, queries };
}

beforeEach(() => {
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", owner);
  requireOfficeUser.mockResolvedValue({ email: owner });
});
afterEach(() => vi.unstubAllEnvs());

it("denies other office users before opening the admin connection", async () => {
  requireOfficeUser.mockResolvedValue({ email: "someone@example.test" });
  await expect(Page()).rejects.toThrow("Private");
  expect(getSupabaseAdmin).not.toHaveBeenCalled();
});

it("summarizes confidence without fetching contact details or mail for the dashboard", async () => {
  const { db } = database();
  const html = renderToStaticMarkup(await Summary({ db }));
  expect(html).toContain("/office/previous-inquiries");
  expect(html.replace(/<[^>]+>/g, "")).toMatch(/7 inquiries.*2 High.*4 Probable.*1 Unverified/);
  expect(html).not.toMatch(/Person 0|Evidence 0/);
  expect(db.from).not.toHaveBeenCalledWith("messages");
});

it("groups repeat submissions and keeps a private chronological timeline with no actions", async () => {
  const { queries } = database();
  const html = renderToStaticMarkup(await Page());
  expect(html.match(/<details/g)).toHaveLength(7);
  expect(html.match(/Event quiz/g)).toHaveLength(10);
  expect(html).toContain("Company 0");
  expect(html).toContain("Evidence 0");
  expect(html).toContain("Planning invitation declined");
  expect(html).toContain("Nov 14, 2026");
  expect(html).toContain("Outreach disabled");
  expect(html).toMatch(/Event quiz.*Planning request.*Archived as a previous inquiry/);
  expect(html).not.toMatch(/Private body|Private internal|Later activity|<form|<button|mailto:|\/office\/prospects/);
  for (const { table, calls } of queries) {
    expect(calls.every(call => ["select", "in", "eq", "order"].includes(call.method))).toBe(true);
    if (["deals", "prospects", "leads", "production_record_classification_status"].includes(table)) {
      expect(calls.some(call => call.method === "eq" && call.args[1] === archived)).toBe(true);
    }
    if (["bookings", "messages", "leads", "deal_stage_history"].includes(table)) {
      expect(calls.some(call => call.method === "in" && call.args[1].length === 7)).toBe(true);
    }
  }
});

it("withholds the review if any history is truncated", async () => {
  database(fixture(), "messages");
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain('role="alert"');
  expect(html).not.toMatch(/Person 0|0 inquiries/);
});

it("fails closed on mixed classifications, unknown confidence, or changed outreach consent", async () => {
  const data = fixture();
  data.deals[0].review.confidence = "unknown";
  expect(await loadPreviousInquiries(database(data).db)).toBeNull();
  data.deals[0].review.confidence = "high";
  data.deals[0].review.outreach_approved = true;
  expect(await loadPreviousInquiries(database(data).db)).toBeNull();
  data.deals[0].review.outreach_approved = false;
  data.production_record_classification_status[0].record_id = "another";
  expect(await loadPreviousInquiries(database(data).db)).toBeNull();
});
