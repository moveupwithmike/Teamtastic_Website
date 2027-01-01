// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadRetentionTiming, retentionTiming } from "./retention-timing";
import { loadPreviousInquiries } from "./previous-inquiries";

vi.mock("server-only", () => ({}));
vi.mock("./previous-inquiries", () => ({ loadPreviousInquiries: vi.fn() }));

const id = "20000000-0000-4000-8000-000000000001";
const user = { id: "owner", email: "owner@example.invalid" };
const base = { version: 1, total: 1, asOf: "2027-03-15T18:00:00Z", lostDays: 90 };
const event = { zone: "America/New_York", completed: "2026-12-15T18:00:00Z", category: "holiday" };
const customer = { id, kind: "customer", hold: null, due: base.asOf, ready: base.asOf, events: [event] };
const loss = { id, kind: "lost", hold: null, lost: event.completed, due: base.asOf };
const archive = { id, hold: null, date: "2026-12-15", zone: "America/Toronto" };
function timing(row = {}, options = {}) {
  return retentionTiming({ ...base, rows: [{ ...customer, ...row }], ...options })[0];
}

it.each([
  ["holiday", "2027-08-17", "2027-09-16"],
  ["largeHoliday", "2027-07-18", "2027-08-17"],
  ["reunion", "2027-06-18", "2027-08-17"],
  ["annual", "2027-08-17", "2027-09-16"],
  ["appreciation", "2027-09-16", "2027-10-16"],
  ["retreat", "2027-07-18", "2027-09-16"],
])("calculates %s review dates from the verified event", (category, from, through) => {
  expect(timing({ events: [{ ...event, category, requested: "2026-10-10T17:00:00Z" }] })).toMatchObject({
    state: "review", confidence: "moderate", leadDays: 66, anniversary: "2027-12-15",
    planning: { rule: category, from, through, expected: "2027-12-15" },
  });
});

it("preserves the original window while open and rolls an expired season forward", () => {
  expect(timing({}, { asOf: "2027-09-17T03:59:59Z" }).planning.from).toBe("2027-08-17");
  expect(timing({}, { asOf: "2027-09-17T04:00:00Z" }).planning.expected).toBe("2028-12-15");
});

it("uses the local start day across midnight, year changes and daylight saving", () => {
  const completed = "2027-01-01T01:00:00Z";
  const due = "2027-04-01T01:00:00Z";
  const events = [{ ...event, completed, started: "2027-01-01T00:00:00Z", requested: "2026-11-01T04:00:00Z" }];
  expect(timing({ events, due, ready: null }, { asOf: "2027-04-01T00:59:59Z" })).toMatchObject({
    state: "waiting", date: "2026-12-31", leadDays: 60, anniversary: "2027-12-31",
  });
  expect(timing({ events, due, ready: null }, { asOf: due })).toMatchObject({ state: "held", reason: "processor" });
  expect(timing({ events, due, ready: due }, { asOf: due }).state).toBe("review");
});

it("clamps leap anniversaries and recovers Feb 29 from the original event", () => {
  const completed = "2024-02-29T17:00:00Z";
  const due = "2024-05-29T17:00:00Z";
  expect(timing({ events: [{ ...event, completed }], due, ready: due }, { asOf: "2027-07-01T15:00:00Z" }))
    .toMatchObject({ anniversary: "2025-02-28", planning: { expected: "2028-02-29" } });
});

it("requires repeated observations within two weeks and the same category", () => {
  const prior = { ...event, completed: "2025-12-01T18:00:00Z" };
  expect(timing({ events: [event, prior] }).confidence).toBe("high");
  expect(timing({ events: [event, { ...prior, category: "annual" }] }).confidence).toBe("moderate");
  expect(timing({ events: [event, { ...prior, completed: "2025-11-30T18:00:00Z" }] }).confidence).toBe("moderate");
  expect(timing({ events: [event, event] }).state).toBe("held");
});

it("skips the first quarterly window inside the 2160-hour floor and requires three observations", () => {
  const events = ["12", "09", "06"].map(month => ({
    ...event, category: "general", completed: "2026-" + month + "-15T18:00:00Z",
  }));
  expect(timing({ events: events.slice(0, 2) }).planning).toBeNull();
  expect(timing({ events, ready: null }, { asOf: "2027-01-01T00:00:00Z" })).toMatchObject({
    state: "waiting", confidence: "high",
    planning: { rule: "quarterly", from: "2027-05-01", through: "2027-05-16", expected: "2027-06-15" },
  });
  const ready = "2027-05-11T00:00:00Z";
  expect(timing({ events, ready }, { asOf: ready }).planning.from).toBe("2027-05-10");
});

it("keeps incomplete evidence out and never substitutes the server timezone", () => {
  for (const zone of ["", null, undefined, "EST", "Not/Real", "+03:00"]) {
    expect(timing({ events: [{ ...event, zone }] })).toMatchObject({ state: "insufficient" });
  }
  for (const row of [{ due: "2027-03-15T17:59:59Z" }, { ready: "2027-04-01T00:00:00Z" },
    { events: [] }, { events: [{ ...event, started: "2026-02-30T12:00:00Z" }] },
    { events: [{ ...event, category: "birthday" }] }, { events: [{ ...event, requested: base.asOf }] }]) {
    expect(() => timing(row)).toThrow();
  }
});

it("respects longer loss waits, deferrals and the 90-day minimum", () => {
  expect(timing(loss).state).toBe("review");
  expect(timing({ ...loss, due: "2027-05-01T00:00:00Z" }, { lostDays: 120 }).state).toBe("waiting");
  expect(() => timing(loss, { lostDays: 120 })).toThrow();
  expect(() => timing({ ...loss, due: "2027-02-01T00:00:00Z" }, { lostDays: 14 })).toThrow();
  for (const hold of ["deferred", "loss", "activity", "payment", "contact", "duplicate", "concern", "evidence"]) {
    expect(timing({ ...loss, hold })).toEqual({ id, kind: "lost", state: "held", reason: hold });
  }
});

beforeEach(() => {
  vi.stubEnv("EDDY_RETENTION_ENABLED", "true");
  vi.stubEnv("EDDY_RETENTION_OWNER_ID", user.id);
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", user.email);
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED", "false");
});
afterEach(() => vi.unstubAllEnvs());

function database(row = archive) {
  return { rpc: vi.fn().mockResolvedValueOnce({ data: { ...base, rows: [{ ...customer, secret: "private" }] } })
    .mockResolvedValueOnce({ data: { ...base, rows: [row] } }) };
}

it("denies disabled, other and anonymous users before any reads", async () => {
  const db = database();
  for (const identity of [null, { id: "other" }, { ...user, is_anonymous: true }]) {
    expect(await loadRetentionTiming({ user: identity, db })).toBeNull();
  }
  vi.stubEnv("EDDY_RETENTION_ENABLED", "false");
  expect(await loadRetentionTiming({ user, db })).toBeNull();
  expect(db.rpc).not.toHaveBeenCalled();
  expect(loadPreviousInquiries).not.toHaveBeenCalled();
});

it("keeps previous inquiries separate, low confidence and context only", async () => {
  vi.mocked(loadPreviousInquiries).mockResolvedValueOnce([{ id, confidence: "high" }]);
  const db = database();
  const snapshot = await loadRetentionTiming({ user, db });
  expect(db.rpc.mock.calls).toEqual([["get_eddy_retention_timing", {}, { get: true }],
    ["get_eddy_inquiry_timing", {}, { get: true }]]);
  expect(snapshot).toMatchObject({ ready: true, rows: [{ kind: "customer" }],
    archive: [{ state: "context", confidence: "low", planning: { from: "2027-08-17" } }] });
  expect(JSON.stringify(snapshot)).not.toMatch(/private|secret|email|approved|draft|send/);
});

it("honors archive holds, invalid dates and classification mismatches", async () => {
  for (const [row, state] of [[{ ...archive, hold: "declined" }, "held"],
    [{ ...archive, date: "2026-02-30" }, "insufficient"], [{ ...archive, zone: "" }, "insufficient"]]) {
    vi.mocked(loadPreviousInquiries).mockResolvedValueOnce([{ id, confidence: "high" }]);
    const db = database();
    db.rpc.mockReset().mockResolvedValueOnce({ data: { ...base, rows: [customer] } })
      .mockResolvedValueOnce({ data: { ...base, rows: [row] } });
    expect(await loadRetentionTiming({ user, db })).toMatchObject({ archive: [{ state }] });
  }
  vi.mocked(loadPreviousInquiries).mockResolvedValueOnce([]);
  expect(await loadRetentionTiming({ user, db: database() })).toMatchObject({ ready: true, archive: null });
});

it("never reads archive data for a different owner", async () => {
  const db = database();
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", "someone@example.invalid");
  expect(await loadRetentionTiming({ user, db })).toMatchObject({ ready: true, archive: undefined });
  expect(db.rpc).toHaveBeenCalledTimes(1);
  expect(loadPreviousInquiries).not.toHaveBeenCalled();
});

it("rejects incomplete RPC data without exposing errors or claiming zero results", async () => {
  for (const data of [null, { ...base, rows: [] }, { ...base, version: 2, rows: [customer] },
    { ...base, total: 2, rows: [customer, customer] }, { ...base, rows: [{ ...customer, hold: "unknown" }] },
    { ...base, rows: [{ ...customer, kind: "warm" }] }]) {
    const db = { rpc: vi.fn().mockResolvedValue({ data }) };
    expect(await loadRetentionTiming({ user, db })).toEqual({ ready: false });
  }
  const db = { rpc: vi.fn().mockRejectedValue(new Error("private")) };
  expect(await loadRetentionTiming({ user, db })).toEqual({ ready: false });
});
