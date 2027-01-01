// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { assessResearchSignals, loadProspectResearch } from "@/lib/server/office/prospect-research";
import OfficeNavigation from "../office-navigation";
import Page from "./page";

const { office } = vi.hoisted(() => ({ office: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb: office }));
vi.mock("next/navigation", () => ({ notFound: () => { throw Error("404"); }, usePathname: () => "/office/prospect-research" }));

const id = n => "11111111-2222-4444-8888-" + String(n).padStart(12, "0");
const user = { id: "owner", email: "owner@example.invalid" };
const now = "2027-01-01T18:00:00Z";
const rpc = vi.fn();
const context = { user, db: { rpc } };
const story = { company_id: id(88), headline: "Juniper Works announces employee appreciation event",
  published: "2026-12-27T00:00:00Z", observed_at: "2026-12-29T00:00:00Z",
  reviewed_at: "2026-12-30T00:00:00Z", reviewed: true, event_date: "2027-02-02",
  expires_at: "2027-01-27T00:00:00Z", url: "https://juniperworks.com/events" };

function sample() {
  const people = Array.from({ length: 21 }, (_, i) => ({
    id: id(i + 1), search: i < 5 ? id(51) : id(52), first: "Candidate " + i, role: i ? "Head of People" : "Events Manager",
    company: i === 0 ? "Juniper Works" : "Company " + (i === 4 || i === 20 ? i-1 : i),
    stage: i < 3 ? "enriched" : i === 3 ? "no_match" : "discovery", email: "private@example.invalid",
    companyKey: id(88+i), domain: i ? "group" + i + ".com" : "juniperworks.com", size: 100, review: "open",
  }));
  return { version: 1, asOf: now, people, signals: [], searches: [
    { id: id(51), date: "2026-12-10T13:00:00Z", expected: 5 },
    { id: id(52), date: "2026-12-16T13:00:00Z", expected: 16 },
  ] };
}
beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse(now));
  vi.stubEnv("EDDY_PROSPECT_RESEARCH_ENABLED", "true");
  vi.stubEnv("EDDY_PROSPECT_RESEARCH_OWNER_ID", user.id);
  vi.stubEnv("EDDY_PROSPECT_RESEARCH_SEARCH_IDS", id(51) + "," + id(52));
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("Provider request forbidden"); }));
  office.mockResolvedValue(context);
  rpc.mockResolvedValue({ data: sample() });
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("reconciles both saved searches and all people without copying identifiers or contact details", async () => {
  const result = await loadProspectResearch(context);
  expect(result).toMatchObject({ ready: true, count: 21, totals: { discovery: 17, enriched: 3, no_match: 1, held: 0 } });
  expect(rpc.mock.calls).toEqual([["get_eddy_prospect_research", { search_ids: [id(51),id(52)] }, { get: true }]]);
  expect(result.companies).toHaveLength(19);
  expect(result.companies.filter(c => c.people.length === 2)).toHaveLength(2);
  expect(result.companies.every(c => c.evidence.state !== "current")).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/11111111-|@|private|group4.com/);
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain("21");
  expect(html).toContain("Event-related role");
  expect(html).toContain("No verified match returned");
  expect(html).not.toMatch(/<form|<a |<button|<script|<input|mailto:|11111111-|@/);
});

it("withholds restricted labels without losing search counts", async () => {
  const data = sample();
  data.people[0].stage = "held";
  rpc.mockResolvedValueOnce({ data });
  const result = await loadProspectResearch(context);
  expect(result).toMatchObject({ count: 21, totals: { held: 1 } });
  expect(JSON.stringify(result)).not.toMatch(/Juniper Works|Candidate 0/);
});
it("respects independent pilot gates and hides both navigation links by default", async () => {
  expect(renderToStaticMarkup(<OfficeNavigation showRetention />)).not.toContain("prospect-research");
  expect(renderToStaticMarkup(<OfficeNavigation showResearch />).match(/href="\/office\/prospect-research"/g)).toHaveLength(2);
  for (const identity of [null, { id: "other" }, { ...user, is_anonymous: true }]) {
    office.mockResolvedValueOnce({ ...context, user: identity });
    await expect(Page()).rejects.toThrow("404");
  }
  for (const value of ["", "bad", id(51) + "," + id(51)]) {
    vi.stubEnv("EDDY_PROSPECT_RESEARCH_SEARCH_IDS", value);
    await expect(Page()).rejects.toThrow("404");
  }
  vi.stubEnv("EDDY_PROSPECT_RESEARCH_SEARCH_IDS", id(51));
  vi.stubEnv("EDDY_PROSPECT_RESEARCH_ENABLED", undefined);
  await expect(Page()).rejects.toThrow("404");
  expect(rpc).not.toHaveBeenCalled();
});
it("fails closed on duplicate people, missing searches, stale snapshots and unrelated signals", async () => {
  for (const alter of [
    d => d.searches.pop(), d => d.people.pop(), d => { d.people[2] = d.people[0]; },
    d => { d.asOf = "2026-01-01T00:00:00Z"; }, d => { d.people[4].search = id(90); },
    d => { d.people[1].stage = "customer"; }, d => { d.people[0].domain = "http://internal"; },
    d => { d.signals = [{ ...story, company_id: id(99) }]; }, d => { d.signals = Array(501).fill(story); },
  ]) {
    const data = sample();
    alter(data);
    rpc.mockResolvedValueOnce({ data });
    expect(await loadProspectResearch(context)).toEqual({ ready: false });
  }
  rpc.mockRejectedValueOnce(Error("private failure"));
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain("Research unavailable");
  expect(html).not.toMatch(/private failure|Saved candidates/);
});
it("keeps conflicting domains under one display name from borrowing an announcement", async () => {
  const data = sample();
  data.people[1].company = data.people[0].company;
  rpc.mockResolvedValueOnce({ data: { ...data, signals: [story] } });
  const result = await loadProspectResearch(context);
  expect(result.companies.find(c => c.company === "Juniper Works")).toMatchObject({ match: null, evidence: { state: "ambiguous" } });
});

const assess = rows => assessResearchSignals(rows, "Juniper Works", "juniperworks.com", Date.parse(now));
it("shows a reviewed first-party event once with its dates and no buying claim", async () => {
  expect(assess([story, { ...story, url: story.url + "/syndicated" }])).toMatchObject({
    state: "current", items: [{ title: story.headline, event: story.event_date, published: story.published, topic: "employee_appreciation" }],
  });
  rpc.mockResolvedValueOnce({ data: { ...sample(), signals: [story] } });
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain(story.url);
  expect(html).toContain("Feb 2, 2027");
  expect(html).toContain("does not establish buying interest");
});
it.each([
  [{ published: null, article_seen_at: now }, "unverified"],
  [{ observed_at: "2027-01-03T00:00:00Z" }, "unverified"],
  [{ reviewed: false }, "unverified"],
  [{ url: "https://juniperworks.com.attacker.example/events" }, "unverified"],
  [{ url: "https://juniperworks.com/events?secret=x" }, "unverified"],
  [{ url: "javascript:alert(1)" }, "unverified"],
  [{ published: "2026-10-23T00:00:00Z" }, "stale"],
  [{ expires_at: now }, "stale"],
  [{ event_date: "2027-02-30" }, "unverified"],
  [{ event_date: "2026-12-20" }, "stale"],
  [{ headline: "Other firm plans holiday event" }, "ambiguous"],
  [{ headline: "Juniper Works adds jobs" }, "ambiguous"],
  [{ headline: "Juniper Works cuts workforce before offsite" }, "negative"],
  [{ headline: "Juniper Works cancels employee appreciation" }, "negative"],
])("withholds unsupported evidence %#", (override, state) => {
  expect(assess([{ ...story, ...override }])).toEqual({ state });
});
it("holds conflicting dates and adverse headlines even when a positive signal is also present", () => {
  expect(assess([story, { ...story, event_date: "2027-02-05" }])).toEqual({ state: "ambiguous" });
  expect(assess([story, { ...story, headline: "Juniper Works announces layoffs" }])).toEqual({ state: "negative" });
});
