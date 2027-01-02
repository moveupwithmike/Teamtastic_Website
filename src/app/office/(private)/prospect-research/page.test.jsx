// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  vi.stubEnv("EDDY_PROSPECT_PRIORITIES_ENABLED", undefined);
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
  if (!("companies" in result)) throw Error("Missing research");
  expect(result.priorities).toBeUndefined();
  expect(result).toMatchObject({ ready: true, count: 21, totals: { discovery: 17, enriched: 3, no_match: 1, held: 0 } });
  expect(rpc.mock.calls).toEqual([["get_eddy_prospect_research", { search_ids: [id(51),id(52)] }, { get: true }]]);
  expect(result.companies).toHaveLength(19);
  expect(result.companies.filter(c => c.people.length === 2)).toHaveLength(2);
  expect(result.companies.every(c => c.evidence.state !== "current")).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/11111111-|@|private|group4.com/);
  const html = renderToStaticMarkup(await Page());
  expect(html).not.toContain("Research priorities");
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
  if (!("companies" in result)) throw Error("Missing research");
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

describe("read-only research priorities", () => {
  beforeEach(() => vi.stubEnv("EDDY_PROSPECT_PRIORITIES_ENABLED", "true"));
  async function priorities(data = sample(), signals = []) {
    rpc.mockResolvedValueOnce({ data: { ...data, signals } });
    const result = await loadProspectResearch(context);
    if (!result || !("priorities" in result) || !result.priorities) throw Error("Missing priorities");
    return result.priorities;
  }

  it("reconciles all 21 once with no assumed demand or duplicate CRM actions", async () => {
    const groups = await priorities();
    expect(Object.values(groups).flat()).toHaveLength(21);
    expect(new Set(Object.values(groups).flat().map(p => p.first)).size).toBe(21);
    expect(groups.dated).toHaveLength(0);
    expect(groups.timing).toHaveLength(3);
    expect(groups.identity).toHaveLength(17);
    expect(groups.noMatch).toHaveLength(1);
    expect(rpc.mock.calls).toEqual([["get_eddy_prospect_research", { search_ids: [id(51), id(52)] }, { get: true }]]);
    expect(JSON.stringify(groups)).not.toMatch(/11111111-|@|private|companyKey|domain|email|prospect_id/);
  });
  it("keeps the priorities switch subordinate to owner authentication and the saved search gate", async () => {
    for (const identity of [null, { id: "other" }, { ...user, is_anonymous: true }]) {
      expect(await loadProspectResearch({ ...context, user: identity })).toBeNull();
    }
    vi.stubEnv("EDDY_PROSPECT_RESEARCH_ENABLED", "false");
    await expect(Page()).rejects.toThrow("404");
    vi.stubEnv("EDDY_PROSPECT_RESEARCH_ENABLED", "true");
    vi.stubEnv("EDDY_PROSPECT_RESEARCH_SEARCH_IDS", "");
    await expect(Page()).rejects.toThrow("404");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("keeps coworkers, completed reviews and withheld people out of dated priorities", async () => {
    const data = sample();
    for (const i of [1, 3, 4]) {
      Object.assign(data.people[i], { company: "Juniper Works", domain: "juniperworks.com", companyKey: id(88) });
    }
    data.people[1].review = "completed";
    data.people[2].stage = "held";
    const groups = await priorities(data, [story, story]);
    expect(groups.dated.map(p => p.first)).toEqual(["Candidate 0"]);
    expect(groups.completed.map(p => p.first)).toEqual(["Candidate 1"]);
    expect(groups.identity).toContainEqual(expect.objectContaining({ first: "Candidate 4" }));
    expect(Object.values(groups).flat()).toHaveLength(20);
    expect(JSON.stringify(groups)).not.toContain('"Candidate 2"');
    expect(JSON.stringify([groups.noMatch, groups.identity, groups.completed])).not.toContain("juniperworks.com");
  });
  it("requires a relevant role and holds conflicting matches by name or domain", async () => {
    const data = sample();
    data.people[0].role = "Former Events Manager";
    expect((await priorities(data, [story])).role).toHaveLength(1);
    for (const conflict of [{ company: "Juniper Works" }, { domain: "www.juniperworks.com" }]) {
      const mixed = sample();
      Object.assign(mixed.people[1], conflict);
      const groups = await priorities(mixed, [story]);
      expect(groups.hold).toHaveLength(2);
      expect(groups.dated).toHaveLength(0);
    }
    data.people[1].companyKey = id(88);
    rpc.mockResolvedValueOnce({ data });
    expect(await loadProspectResearch(context)).toEqual({ ready: false });
  });
  it.each([
    { headline: "Juniper Works cancels the team retreat" }, { reviewed: false }, { reviewed: "false" },
    { event_date: "2027-02-20" }, { event_date: "invalid" }, { headline: "Unrelated event" },
    { url: "https://elsewhere.com/news" },
  ])("holds mixed or conflicting evidence %# even with a valid story", async change => {
    const groups = await priorities(sample(), [story, { ...story, ...change }]);
    expect(groups.hold).toHaveLength(1);
    expect(groups.dated).toHaveLength(0);
  });
  it("expires at exactly 30 days and ignores past events and legacy scores", async () => {
    const data = sample();
    Object.assign(data.people[0], { score: 100, status: "qualified" });
    const groups = await priorities(data, [{ ...story, published: "2026-12-02T18:00:00Z" },
      { ...story, event_date: "2026-12-31" }, { ...story, expires_at: now }]);
    expect(groups.dated).toHaveLength(0);
    expect(groups.timing).toHaveLength(3);
    expect(JSON.stringify(groups)).not.toMatch(/score|qualified/);
  });
  it("ranks by nearest event then freshest publication regardless of input order", async () => {
    const data = sample();
    data.people[2].review = "in_progress";
    const stories = [story, ...[1, 2].map(i => ({
      ...story, company_id: id(88 + i), headline: "Company " + i + " plans holiday party",
      published: i === 1 ? story.published : "2026-12-28T00:00:00Z",
      url: "https://group" + i + ".com/events", event_date: "2027-01-01",
    })), { ...story, headline: "Juniper Works plans holiday party", url: story.url + "/two", event_date: "2027-03-01" }];
    const groups = await priorities(data, stories);
    expect(groups.dated.map(p => p.first)).toEqual(["Candidate 2", "Candidate 1", "Candidate 0"]);
    expect(groups.dated[2].event.event).toBe(story.event_date);
    data.people.reverse();
    expect(await priorities(data, stories.reverse())).toEqual(groups);
  });
  it("renders an honest empty state, source, guidance and no outreach controls", async () => {
    const empty = renderToStaticMarkup(await Page());
    expect(empty).toContain("No open reviews");
    expect(empty).toContain("Verify timing");
    expect(empty).toContain("Verify identity");
    rpc.mockResolvedValueOnce({ data: { ...sample(), signals: [story] } });
    const html = renderToStaticMarkup(await Page());
    const list = html.slice(html.indexOf("Research priorities"), html.indexOf("Saved companies"));
    expect(list).toContain(story.url);
    expect(list).toContain("Review dated activity");
    expect(list).toContain("Check who organizes");
    expect(list).toContain("Feb 2, 2027");
    expect(html).not.toMatch(/<form|<a |<button|<script|<input|mailto:|11111111-|@/);
  });
});

it("rejects malformed held stages before revealing any names", async () => {
  const data = sample();
  Object.assign(data.people[3], { stage: ["held"], first: "Withheld" });
  rpc.mockResolvedValueOnce({ data });
  const result = await loadProspectResearch(context);
  expect(JSON.stringify(result)).not.toContain("Withheld");
  expect(result).toEqual({ ready: false });
});

it("does not use the two existing pilot owners as a fallback for research", async () => {
  for (const feature of ["EDDY_SALES_BRIEF", "EDDY_RETENTION"]) {
    vi.stubEnv(feature + "_ENABLED", "true");
    vi.stubEnv(feature + "_OWNER_ID", user.id);
  }
  vi.stubEnv("EDDY_PROSPECT_RESEARCH_OWNER_ID", "another-admin");
  vi.stubEnv("EDDY_PROSPECT_PRIORITIES_ENABLED", "true");
  vi.stubEnv("EDDY_PROSPECT_BRIEF_ENABLED", "true");
  await expect(Page()).rejects.toThrow("404");
  expect(await loadProspectResearch(context)).toBeNull();
  expect(rpc).not.toHaveBeenCalled();
});

it("refuses a duplicate candidate represented twice using different UUID casing",async()=>{
  vi.stubEnv("EDDY_PROSPECT_PRIORITIES_ENABLED","true");
  const data=sample();
  data.people[0].id="abcdefab-1111-4444-8888-111111111111";
  data.people[6].id=data.people[0].id.toUpperCase();
  rpc.mockResolvedValueOnce({ data });
  expect(await loadProspectResearch(context)).toEqual({ready:false});
});

it("rechecks event eligibility at the time of display when a snapshot crosses midnight",async()=>{
  vi.stubEnv("EDDY_PROSPECT_PRIORITIES_ENABLED","true");
  const data={...sample(),asOf:"2027-01-01T23:59:59Z",signals:[{...story,event_date:"2027-01-01"}]};
  vi.mocked(Date.now).mockReturnValue(Date.parse("2027-01-02T00:00:00Z"));
  rpc.mockResolvedValueOnce({data});
  expect(await loadProspectResearch(context)).toMatchObject({ready:true,priorities:{dated:[],timing:expect.any(Array)}});
});
