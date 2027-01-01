// @vitest-environment node
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, within } from "@testing-library/dom";
import { renderToStaticMarkup } from "react-dom/server";
import { loadPreviousInquiries } from "@/lib/server/office/previous-inquiries";
import { loadOpportunityCalendar } from "@/lib/server/office/opportunity-calendar";
import { loadSalesBrief } from "@/lib/server/office/morning-sales-brief";
import MorningSalesBrief from "../morning-sales-brief";
import OpportunityCalendar from "./opportunity-calendar";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/office/previous-inquiries", () => ({ loadPreviousInquiries: vi.fn() }));

const user = { id: "owner", email: "office@example.invalid" };
const asOf = "2027-03-14T05:30:00Z"; // Eastern midnight before the spring clock change.
const id = n => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
const customer = { kind: "customer", id: id(1), hold: null, due: "2027-03-14T03:00:00Z",
  ready: "2027-03-14T04:00:00Z", events: [{ completed: "2026-12-14T03:00:00Z",
    requested: "2026-10-01T16:00:00Z", zone: "America/New_York", category: "holiday" }] };
const lost = (n, due) => ({ kind: "lost", id: id(n), lost: "2026-09-01T02:00:00Z", due, hold: null });
const clue = { id: id(21), date: "2026-12-15", zone: "America/Chicago", hold: null };
const payload = rows => ({ version: 1, rows, total: rows.length, asOf, lostDays: 90 });

function fixture(rows, archive = []) {
  const tables = { rebooking_eligibilities: [], eddy_sales_deals: [], eddy_sales_prospects: [],
    companies: [], prospects: archive.map(row => ({ id: row.id, status: "previous_inquiry", full_name: "Former inquiry" })) };
  rows.forEach((row, i) => {
    const paid = row.kind === "customer";
    const deal = paid ? id(800 + i) : row.id;
    if (paid) tables.rebooking_eligibilities.push({ id: row.id, completed_deal_id: deal, status: "pending",
      eligible_at: row.due, eddy_review_ready_at: row.ready });
    tables.eddy_sales_deals.push({ id: deal, prospect_id: id(1000 + i), stage: paid ? "completed" : "closed_lost",
      outcome: paid ? "won" : "lost", package_name: "Trivia", notes: "private" });
    tables.eddy_sales_prospects.push({ id: id(1000 + i), full_name: "Organizer " + i, company_id: id(2000 + i) });
    tables.companies.push({ id: id(2000 + i), name: "Example " + i });
  });
  const reads = [];
  const db = {
    rpc: vi.fn(async (name, args, opts) => {
      expect(args).toEqual({});
      expect(opts).toEqual({ get: true });
      if (name === "get_eddy_retention_timing") return { data: payload(rows) };
      if (name === "get_eddy_inquiry_timing") return { data: payload(archive) };
      throw Error("Unexpected RPC");
    }),
    from: vi.fn(table => ({ select: fields => ({ in: async (key, ids) => {
      reads.push({ table, fields, ids });
      return { data: tables[table].filter(row => ids.includes(row[key])).reverse() };
    } }) })),
  };
  return { db, user, reads, tables };
}

const { document } = new JSDOM().window;
const screen = within(document.body);

function render(element) {
  document.body.innerHTML = renderToStaticMarkup(element);
  return { container: document.body };
}

beforeEach(() => {
  vi.stubEnv("EDDY_RETENTION_ENABLED", "true");
  vi.stubEnv("EDDY_RETENTION_OWNER_ID", user.id);
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED", "false");
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", "different@example.invalid");
});
afterEach(() => { document.body.replaceChildren(); vi.unstubAllEnvs(); });

it("never queries for disabled, anonymous or non-owner requests", async () => {
  const { db } = fixture([customer]);
  for (const identity of [null, { id: "other" }, { ...user, is_anonymous: true }]) {
    expect(await loadOpportunityCalendar({ user: identity, db }, 7)).toBeNull();
  }
  vi.stubEnv("EDDY_RETENTION_ENABLED", "false");
  expect(await loadOpportunityCalendar({ user, db }, 7)).toBeNull();
  expect(db.rpc).not.toHaveBeenCalled();
  expect(db.from).not.toHaveBeenCalled();
});

it("buckets Eastern calendar days across DST, including later today and all cutoff dates", async () => {
  const dates = ["2027-03-14T04:59:00Z", asOf, "2027-03-14T06:00:00Z", "2027-04-14T03:59:00Z",
    "2027-04-14T04:00:00Z", "2027-05-13T04:00:00Z", "2027-05-14T04:00:00Z",
    "2027-06-12T04:00:00Z", "2027-06-13T04:00:00Z"];
  const ctx = fixture(dates.map((date, i) => lost(i + 1, date)).reverse());
  const calendar = await loadOpportunityCalendar(ctx, undefined);
  expect(calendar).toMatchObject({ ready: true, counts: [2, 2, 2, 2, 1], today: "2027-03-14" });
  const { container } = render(<OpportunityCalendar calendar={calendar} />);
  expect(screen.getByText("Overdue")).toBeInTheDocument();
  expect(screen.getByText("Due today")).toBeInTheDocument();
  expect(screen.getByText("Later today")).toBeInTheDocument();
  expect(screen.getByText("Example 8").closest("details")).toHaveTextContent("Mar 13, 2027");
  expect(screen.getByText("Example 0").closest("details")).toHaveTextContent("Jun 13, 2027");
  expect(container.querySelectorAll("details")).toHaveLength(9);
  for (const link of screen.getAllByRole("link")) {
    expect(link.getAttribute("href")).toMatch(/^#review-\d+$/);
    expect(container.querySelector(link.getAttribute("href"))).toBeTruthy();
  }
});

it("shows a seasonal window once with its own exact history and no write controls", async () => {
  const ctx = fixture([customer]);
  ctx.tables.companies[0].name = "<script>Example</script>";
  const calendar = await loadOpportunityCalendar(ctx, undefined);
  expect(calendar).toMatchObject({ counts: [0, 0, 0, 0, 1], entries: [
    { person: "Organizer 0", interest: "Trivia", day: "2027-08-15", anniversary: "2027-12-13", leadDays: 73 },
  ] });
  const { container } = render(<OpportunityCalendar calendar={calendar} />);
  expect(screen.getByText("August 2027")).toBeInTheDocument();
  expect(container.querySelectorAll("details")).toHaveLength(1);
  const summary = container.querySelector("summary");
  fireEvent.click(summary);
  expect(container.querySelector("details").open).toBe(true);
  expect(container).toHaveTextContent("Aug 15, 2027 – Sep 14, 2027");
  expect(container).toHaveTextContent("73 days");
  expect(container).toHaveTextContent("moderate confidence");
  expect(container).toHaveTextContent("Dec 13, 2027");
  expect(container.querySelector("script,button,form,input,[contenteditable]")).toBeNull();
  expect(JSON.stringify(calendar)).not.toMatch(/private|11111111-|@|prospect_id/);
  expect(ctx.db.rpc).toHaveBeenCalledTimes(1);
  expect(loadPreviousInquiries).not.toHaveBeenCalled();
});

it("keeps held and incomplete rows anonymous, without calendar counts or name reads", async () => {
  const ctx = fixture([{ ...customer, hold: "processor" }, { ...lost(2, asOf), hold: "deferred" },
    { ...customer, id: id(3), events: [{ ...customer.events[0], zone: "" }] }]);
  const calendar = await loadOpportunityCalendar(ctx, undefined);
  expect(calendar).toMatchObject({ counts: [0, 0, 0, 0, 0], entries: [] });
  const { container } = render(<OpportunityCalendar calendar={calendar} />);
  expect(container).toHaveTextContent("Verification pending (1)");
  expect(container).toHaveTextContent("Postponed (1)");
  expect(container).toHaveTextContent("Time zone needs review (1)");
  expect(ctx.db.from).not.toHaveBeenCalled();
  expect(container).not.toHaveTextContent("Previous Inquiries");
});

it("separates seasonal clues from opportunities and never resolves declined identities", async () => {
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", user.email);
  const archive = [clue, { ...clue, id: id(22), hold: "declined" }, { ...clue, id: id(23), date: null }];
  vi.mocked(loadPreviousInquiries).mockResolvedValueOnce(archive.map(row => ({ id: row.id, confidence: "high" })));
  const ctx = fixture([], archive);
  const calendar = await loadOpportunityCalendar(ctx, 3);
  expect(calendar).toMatchObject({ counts: [0,0,0,0,0], archive: { entries: [{ confidence: "low", person: "Former inquiry" }] } });
  expect(ctx.reads).toEqual([{ table: "prospects", fields: "id,full_name,status", ids: [clue.id] }]);
  render(<OpportunityCalendar calendar={calendar} />);
  const panel = within(screen.getByRole("region", { name: /Previous Inquiries/ }));
  expect(panel.getByText("Former inquiry")).toBeInTheDocument();
  expect(panel.getByText("Declined invitation (1)")).toBeInTheDocument();
  expect(panel.getByText("Date or time zone needs review (1)")).toBeInTheDocument();
  expect(panel.getByText("Context only")).toBeInTheDocument();
  expect(panel.queryByText("Review available since")).toBeNull();
});

it("isolates archive inconsistencies without hiding the main calendar", async () => {
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", user.email);
  for (const count of [null, 2, 1]) {
    vi.mocked(loadPreviousInquiries).mockResolvedValueOnce([{ id: clue.id, confidence: "high" }]);
    const ctx = fixture([customer], [clue]);
    ctx.tables.prospects[0].status = "qualified";
    expect(await loadOpportunityCalendar(ctx, count)).toMatchObject({ ready: true, archive: null });
  }
});

it("fails closed on missing, duplicated, reassigned or changed evidence", async () => {
  for (const alter of [
    t => { t.eddy_sales_deals.pop(); },
    t => { t.eddy_sales_prospects[1] = t.eddy_sales_prospects[0]; },
    t => { t.eddy_sales_deals[1].prospect_id = t.eddy_sales_deals[0].prospect_id; },
    t => { t.eddy_sales_deals[1].outcome = "open"; },
    t => { t.rebooking_eligibilities[0].status = "cancelled"; },
    t => { t.rebooking_eligibilities[0].eddy_review_ready_at = null; },
  ]) {
    const ctx = fixture([customer, lost(2, asOf)]);
    alter(ctx.tables);
    expect(await loadOpportunityCalendar(ctx, undefined)).toEqual({ ready: false });
  }
});

it("reads all windows beyond the legacy card limit with bounded batches", async () => {
  const ctx = fixture(Array.from({ length: 81 }, (_, i) => lost(i + 1, asOf)));
  const calendar = await loadOpportunityCalendar(ctx, undefined);
  expect(calendar).toMatchObject({ counts: [81,0,0,0,0] });
  expect(ctx.reads).toHaveLength(9);
  expect(ctx.reads.every(read => read.ids.length <= 40)).toBe(true);
});

const general = { ...customer, events: [{ ...customer.events[0], category: "general" }] };
const previous = brief => brief.sections.find(section => section.key === "previous");

function briefFixture(rows, archive = []) {
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED", "true");
  vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID", user.id);
  const ctx = fixture(rows, archive);
  const sales = { version: 1, asOf, mailboxCurrent: false, sections: {
    previous: { total: 1, cards: [{ name: "Legacy only", communication: "hold", reason: "cooldown" }] },
    research: { total: 1, cards: [{ name: "Independent task", communication: "hold", reason: "research" }] },
  } };
  const messages = { data: [], count: 0 };
  const query = {
    select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(), lte: vi.fn().mockReturnThis(),
    order: vi.fn(field => field === "id" ? messages : query),
  };
  const db = {
    rpc: vi.fn((name, args, options) => name === "get_eddy_morning_sales_brief"
      ? { data: sales } : ctx.db.rpc(name, args, options)),
    from: vi.fn(table => table === "eddy_sales_messages" ? query : ctx.db.from(table)),
  };
  return { ...ctx, sales, messages, query, db };
}

it("requires both pilots for calendar reads and preserves the single-pilot brief", async () => {
  const ctx = briefFixture([general]);
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED", "false");
  expect(await loadSalesBrief(ctx)).toBeNull();
  expect(ctx.db.rpc).not.toHaveBeenCalled();
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED", "true");
  vi.stubEnv("EDDY_RETENTION_OWNER_ID", "someone-else");
  const brief = await loadSalesBrief(ctx);
  expect(brief.calendar).toBeUndefined();
  expect(previous(brief).cards[0].name).toBe("Legacy only");
  expect(ctx.db.rpc).toHaveBeenCalledExactlyOnceWith("get_eddy_morning_sales_brief");
  expect(ctx.db.from).not.toHaveBeenCalled();
});

it("uses only open customer windows in today's priorities and separates losses and later dates", async () => {
  const ctx = briefFixture([general, lost(2, asOf), lost(3, "2027-03-14T06:00:00Z"),
    { ...customer, id: id(4) }, { ...customer, id: id(5), hold: "concern" }]);
  const brief = await loadSalesBrief(ctx);
  expect(previous(brief)).toMatchObject({ total: 1, cards: [{ company: "Example 0", prior: "2026-12-13" }] });
  expect(brief.calendar).toMatchObject({ ready: true, lostTotal: 1, losses: [{ company: "Example 1" }],
    upcoming: [1, 0, 0, 1], next: [{ company: "Example 2", waiting: true },
      { company: "Example 3", rule: "holiday", day: "2027-08-15" }] });
  expect(ctx.db.rpc.mock.calls).toEqual([["get_eddy_morning_sales_brief"], ["get_eddy_retention_timing", {}, { get: true }]]);
  expect(JSON.stringify(brief)).not.toMatch(/11111111-|private|Legacy only|Example 4|@|prospect_id/);
  const { container } = render(<MorningSalesBrief brief={brief} />);
  expect(screen.getByText("Example 0").closest("details")).toHaveTextContent("No outreach is authorized");
  expect(screen.getByText("Example 2").closest("details")).toHaveTextContent("Earliest review");
  expect(screen.getByText("Example 3").closest("details")).toHaveTextContent("Aug 15, 2027 – Sep 14, 2027");
  expect(screen.getByText("Example 3").closest("details")).toHaveTextContent("Wait for the planning window");
  expect(screen.getByText(/Gmail sync is incomplete/)).toBeInTheDocument();
  expect(screen.getByRole("link")).toHaveAttribute("href", "/office/retention#calendar-title");
  expect(screen.getAllByRole("button")).toHaveLength(6);
  expect(container.querySelector("form,input,textarea,[contenteditable]")).toBeNull();
  expect(container).not.toHaveTextContent("Previous Inquiries");
});

it("keeps the latest inbound hold without reading message bodies or held names", async () => {
  const ctx = briefFixture([general, lost(2, asOf)]);
  const reply = (i, classification) => ({ prospect_id: id(1000 + i), classification });
  ctx.messages.data = [reply(0, "out_of_office"), reply(1, "interested"), reply(1, "out_of_office")];
  ctx.messages.count = 3;
  const brief = await loadSalesBrief(ctx);
  expect(previous(brief)).toMatchObject({ total: 0, cards: [] });
  expect(brief.calendar.lostTotal).toBe(1);
  expect(ctx.query.select).toHaveBeenCalledWith("prospect_id,classification", { count: "exact" });
  expect(ctx.query.eq).toHaveBeenCalledWith("direction", "inbound");
  expect(ctx.query.lte).toHaveBeenCalledWith("received_at", asOf);
  expect(ctx.query.order.mock.calls).toEqual([["received_at", { ascending: false }], ["id"]]);
  expect(ctx.reads.find(read => read.table === "eddy_sales_prospects").ids).toEqual([id(1001)]);
});

it("limits previews without reducing totals", async () => {
  const ctx = briefFixture([...Array.from({ length: 13 }, (_, i) => ({ ...general, id: id(i + 1) })),
    ...Array.from({ length: 4 }, (_, i) => lost(i + 50, asOf)),
    ...Array.from({ length: 4 }, (_, i) => lost(i + 60, "2027-04-01T00:00:00Z"))]);
  const brief = await loadSalesBrief(ctx);
  expect(previous(brief).total).toBe(13);
  expect(previous(brief).cards).toHaveLength(12);
  expect(brief.calendar.lostTotal).toBe(4);
  expect(brief.calendar.losses).toHaveLength(3);
  expect(brief.calendar.upcoming).toEqual([4,0,0,0]);
  expect(brief.calendar.next).toHaveLength(3);
});

it("uses owner-only inquiry counts as context without exposing archived contacts", async () => {
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", user.email);
  const archive = [clue, { ...clue, id: id(22), hold: "declined" }];
  vi.mocked(loadPreviousInquiries).mockResolvedValueOnce(archive.map(row => ({ id: row.id, confidence: "high" })));
  const ctx = briefFixture([], archive);
  const brief = await loadSalesBrief(ctx);
  expect(brief.calendar).toMatchObject({ clues: 1, lostTotal: 0, upcoming: [0,0,0,0] });
  expect(previous(brief).total).toBe(0);
  expect(ctx.db.from).not.toHaveBeenCalled();
  render(<MorningSalesBrief brief={brief} />);
  expect(screen.getByText(/1 seasonal clue/)).toHaveTextContent("Context only");
  expect(JSON.stringify(brief)).not.toMatch(/11111111-|Former inquiry/);
  vi.mocked(loadPreviousInquiries).mockResolvedValueOnce([]);
  expect((await loadSalesBrief(ctx)).calendar).toMatchObject({ ready: true, clues: null });
});

it("preserves unrelated priorities but hides the legacy list on inconsistent calendar reads", async () => {
  for (const invalidate of [
    ctx => { ctx.messages.count = 1; },
    ctx => { ctx.tables.companies = []; },
    ctx => { ctx.sales.asOf = "2027-03-14T04:59:59Z"; },
    ctx => { ctx.db.from.mockImplementation(() => { throw Error("private"); }); },
  ]) {
    const ctx = briefFixture([general]);
    invalidate(ctx);
    const brief = await loadSalesBrief(ctx);
    expect(brief).toMatchObject({ ready: true, calendar: { ready: false } });
    expect(previous(brief)).toEqual({ key: "previous", total: null, cards: [] });
    render(<MorningSalesBrief brief={brief} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Calendar unavailable");
    expect(screen.getByText("Independent task")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/private|Legacy only/);
  }
});

it("offers the same private check only for due reviews, never for future or archive entries", async () => {
  vi.stubEnv("EDDY_RETENTION_PREVIEW_ENABLED", "true");
  vi.stubEnv("EDDY_RETENTION_PREVIEW_KEY", "ab".repeat(32));
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", user.email);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse(asOf));
  try {
    const ctx = briefFixture([general, lost(2, asOf), { ...customer, id: id(3) }], [clue]);
    ctx.sales.mailboxCurrent = true;
    vi.mocked(loadPreviousInquiries).mockResolvedValue([{ id: clue.id, confidence: "high" }]);
    const calendar = await loadOpportunityCalendar(ctx, 1);
    const brief = await loadSalesBrief(ctx);
    expect(calendar.entries.filter(entry => entry.preview)).toHaveLength(2);
    expect(calendar.archive.entries[0]).not.toHaveProperty("preview");
    expect(previous(brief).cards[0].preview).toEqual(expect.any(String));
    expect(brief.calendar.losses[0].preview).toEqual(expect.any(String));
    expect(brief.calendar.next[0]).not.toHaveProperty("preview");
    expect(JSON.stringify({ brief, calendar })).not.toMatch(/11111111-|private-id|prospect|@|Hi Organizer/);
    for (const view of [<OpportunityCalendar key="calendar" calendar={calendar} />, <MorningSalesBrief key="brief" brief={brief} />]) {
      const { container } = render(view);
      expect(screen.getAllByText("Preview draft")).toHaveLength(2);
      expect(container.querySelector("form,textarea,input,[contenteditable],a[href^='mailto:']")).toBeNull();
    }
  } finally {
    clock.mockRestore();
  }
});
