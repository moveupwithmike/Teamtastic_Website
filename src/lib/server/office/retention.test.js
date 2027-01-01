// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { canSeeRetention, loadRetention } from "./retention";
import { loadPreviousInquiries } from "./previous-inquiries";

vi.mock("server-only", () => ({}));
vi.mock("./previous-inquiries", () => ({ loadPreviousInquiries: vi.fn() }));
const user = { id: "owner", email: "owner@example.invalid" };
const card = { kind: "customer", person: "Alex", company: "Example", package: "Trivia",
  happened: "2026-03-10T13:00:00Z", due: "2026-06-08T13:00:00Z", email: "secret@example.invalid", note: "private" };
const sample = { version: 1, asOf: "2026-12-31T15:00:00Z", lostDays: 90,
  sections: [{ kind: "customer", decision: "review", total: 1 }, { kind: "customer", decision: "legacy", total: 2 },
    { kind: "lost", decision: "waiting", total: 1 }], cards: [card] };

beforeEach(() => {
  vi.stubEnv("EDDY_RETENTION_ENABLED", "true");
  vi.stubEnv("EDDY_RETENTION_OWNER_ID", user.id);
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", user.email);
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED", "false");
});
afterEach(() => vi.unstubAllEnvs());

it("refuses missing, disabled, anonymous and other identities before any read", async () => {
  const db = { rpc: vi.fn() };
  for (const identity of [null, { id: "other" }, { ...user, is_anonymous: true }]) {
    expect(await loadRetention({ user: identity, db })).toBeNull();
  }
  vi.stubEnv("EDDY_RETENTION_OWNER_ID", " ");
  expect(canSeeRetention(user)).toBe(false);
  vi.stubEnv("EDDY_RETENTION_OWNER_ID", user.id);
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED", "true");
  for (const flag of [undefined, "false", "1", "TRUE"]) {
    vi.stubEnv("EDDY_RETENTION_ENABLED", flag);
    expect(await loadRetention({ user, db })).toBeNull();
  }
  expect(db.rpc).not.toHaveBeenCalled();
  expect(loadPreviousInquiries).not.toHaveBeenCalled();
});

it("uses a single GET and only releases validated details and an independent archive count", async () => {
  const db = { rpc: vi.fn().mockResolvedValue({ data: sample }) };
  vi.mocked(loadPreviousInquiries).mockResolvedValueOnce(Array(7).fill({ id: "private" }));
  const result = await loadRetention({ user, db });
  expect(db.rpc).toHaveBeenCalledExactlyOnceWith("get_eddy_retention_review", {}, { get: true });
  expect(result).toMatchObject({ ready: true, archive: 7, totals: { customer: 1, held: 2, waiting: 1, lost: 0 } });
  expect(JSON.stringify(result)).not.toMatch(/private|secret|email/);
  vi.mocked(loadPreviousInquiries).mockResolvedValueOnce(null);
  expect(await loadRetention({ user, db })).toMatchObject({ ready: true, archive: null });
});

it("does not extend archive access to the retention owner", async () => {
  const db = { rpc: vi.fn().mockResolvedValue({ data: sample }) };
  vi.stubEnv("EDDY_WARM_PROSPECTS_OWNER_EMAIL", "other@example.invalid");
  expect(await loadRetention({ db, user })).toMatchObject({ ready: true, archive: undefined });
  expect(loadPreviousInquiries).not.toHaveBeenCalled();
});

it("distinguishes an empty snapshot from an unavailable one", async () => {
  vi.mocked(loadPreviousInquiries).mockResolvedValueOnce([]);
  const db = { rpc: vi.fn().mockResolvedValue({ data: { ...sample, cards: [], sections: [] } }) };
  expect(await loadRetention({ user, db })).toMatchObject({ ready: true, archive: 0, cards: [] });
  db.rpc.mockRejectedValueOnce(new Error("internal"));
  expect(await loadRetention({ user, db })).toEqual({ ready: false });
});

it.each([
  { version: 2 }, { lostDays: 0 }, { asOf: "unknown" }, { cards: [] }, { sections: null },
  { sections: [...sample.sections, sample.sections[0]] },
  { sections: [{ kind: "customer", decision: "send", total: 1 }] },
  { cards: [{ ...card, kind: "lost" }] }, { cards: [{ ...card, company: {} }] },
  { cards: [{ ...card, due: "2100-01-01" }] },
])("fails closed on inconsistent snapshots %#", async patch => {
  const db = { rpc: vi.fn().mockResolvedValue({ data: { ...sample, ...patch } }) };
  expect(await loadRetention({ db, user })).toEqual({ ready: false });
  expect(loadPreviousInquiries).not.toHaveBeenCalled();
});
