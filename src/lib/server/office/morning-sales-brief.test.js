// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {loadSalesBrief} from "./morning-sales-brief";

vi.mock("server-only", () => ({}));
const owner = { id:"owner" };
const sample = {
  version:1, asOf:"2026-12-31T20:00:00Z", mailboxCurrent:true,
  sections:{
    inquiries:{total:1,cards:[{name:"Sample organizer",company:"Example team",interest:"Trivia",
      eventDate:"2027-01-01",score:87,evidenceAt:"2026-12-31T19:00:00Z",reason:"qualified",
      communication:"draft",email:"private@example.invalid",body:"Private conversation"}]},
    proposals:{total:1,cards:[{name:"Planner",reason:"decision",deadline:"2027-01-02",
      dueAt:"2026-12-30T10:00:00Z",communication:"sent"}]},
  },
};
function enable() {
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED","true");
  vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID",owner.id);
}

describe("Prospect research in the Morning Sales Brief", () => {
  const id = n => "11111111-2222-4444-8888-" + String(n).padStart(12, "0");
  const brief = { ...sample, sections: { ...sample.sections, research: { total: 3,
    cards: [1, 2, 3].map(i => ({ name: "Original " + i, reason: "research", communication: "hold" })) } } };
  function setup() {
    enable();
    vi.stubEnv("EDDY_RETENTION_ENABLED", "false");
    vi.stubEnv("EDDY_PROSPECT_RESEARCH_ENABLED", "true");
    vi.stubEnv("EDDY_PROSPECT_RESEARCH_OWNER_ID", owner.id);
    vi.stubEnv("EDDY_PROSPECT_RESEARCH_SEARCH_IDS", id(80));
    vi.stubEnv("EDDY_PROSPECT_PRIORITIES_ENABLED", "true");
    vi.stubEnv("EDDY_PROSPECT_BRIEF_ENABLED", "true");
    vi.spyOn(Date, "now").mockReturnValue(Date.parse(brief.asOf));
    const people = Array.from({ length: 21 }, (_, i) => ({
      first: "Hidden candidate " + i, role: "Head of People", company: i === 8 ? "Company 0" : "Company " + i,
      id: id(i), search: id(80), stage: i < 3 ? "enriched" : i === 3 ? "no_match" : "discovery",
      companyKey: id(30 + i), domain: "sample" + i + ".com", size: 100, review: "open",
    }));
    const data = { version: 1, asOf: brief.asOf, people, signals: [],
      searches: [{ id: id(80), date: "2026-12-10T12:00:00Z", expected: people.length }] };
    const rpc = vi.fn().mockResolvedValueOnce({ data: brief }).mockResolvedValueOnce({ data });
    return { data, rpc, load: () => loadSalesBrief({ user: owner, db: { rpc } }) };
  }
  afterEach(() => vi.restoreAllMocks());
  it("adds one aggregate read, preserves all six totals and withholds individual records", async () => {
    const { rpc, load } = setup();
    const result = await load();
    expect(rpc.mock.calls).toEqual([["get_eddy_morning_sales_brief"],
      ["get_eddy_prospect_research", { search_ids: [id(80)] }, { get: true }]]);
    expect(result.sections.map(s => s.total)).toEqual([0, 1, 0, 1, 0, 3]);
    expect(result.sections[5].cards).toMatchObject(brief.sections.research.cards);
    expect(result).toMatchObject({ research: { ready: true, timing: 3, identity: 17, dated: 0,
      role: 0, hold: 0, nextDate: null } });
    expect(JSON.stringify(result)).not.toMatch(/Hidden candidate|11111111-|sample0|Head of People|Company 0/);
  });
  it("summarizes verified events without sharing articles or promoting coworkers and completed reviews", async () => {
    const { data, load } = setup();
    data.people[1].review = "completed";
    data.people[2].stage = "held";
    data.signals.push({ company_id: id(30), headline: "Company 0 announces team retreat",
      url: "https://sample0.com/event", published: "2026-12-24T00:00:00Z", observed_at: "2026-12-25T00:00:00Z",
      reviewed: true, reviewed_at: "2026-12-26T00:00:00Z", event_date: "2027-01-12", expires_at: "2027-01-18T00:00:00Z" });
    const result = await load();
    expect(result).toMatchObject({ research: { dated: 1, nextDate: "2027-01-12", timing: 0, identity: 17 } });
    expect(JSON.stringify(result)).not.toMatch(/sample0|retreat|Company 0|Hidden candidate/);
  });
  it.each(["EDDY_PROSPECT_BRIEF_ENABLED", "EDDY_PROSPECT_RESEARCH_ENABLED",
    "EDDY_PROSPECT_PRIORITIES_ENABLED", "EDDY_PROSPECT_RESEARCH_OWNER_ID",
    "EDDY_PROSPECT_RESEARCH_SEARCH_IDS"])("does not read research without %s", async key => {
    const { rpc, load } = setup();
    vi.stubEnv(key, undefined);
    expect(await load()).not.toHaveProperty("research");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_eddy_morning_sales_brief");
  });
  it("keeps the original brief if the snapshot is stale, incomplete or unavailable", async () => {
    for (const failure of ["stale", "missing", "error"]) {
      const { data, load, rpc } = setup();
      if (failure === "stale") data.asOf = "2026-12-31T19:58:00Z";
      if (failure === "missing") data.people.pop();
      if (failure === "error") rpc.mockReset().mockResolvedValueOnce({ data: brief }).mockRejectedValueOnce(Error("private"));
      const result = await load();
      expect(result).toMatchObject({ ready: true, research: { ready: false } });
      expect(result.sections[5].total).toBe(3);
      expect(JSON.stringify(result)).not.toContain("private");
    }
  });
});
afterEach(() => { vi.unstubAllEnvs(); });
describe("Morning sales brief", () => {
  it("fails closed before reading data for disabled, anonymous or additional office users", async () => {
    const db = {rpc:vi.fn()};
    vi.stubEnv("EDDY_SALES_BRIEF_ENABLED",undefined);
    expect(await loadSalesBrief({db,user:owner})).toBeNull();
    enable();
    for (const user of [null,{}, {id:"someone-else"},{...owner,is_anonymous:true}]) {
      expect(await loadSalesBrief({db,user})).toBeNull();
    }
    vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID","");
    expect(await loadSalesBrief({db,user:owner})).toBeNull();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("only reads one snapshot and returns allowlisted fields",async()=>{
    enable();
    const rpc = vi.fn().mockResolvedValue({data:sample});
    const brief = await loadSalesBrief({db:{rpc},user:owner});
    expect(JSON.stringify(brief)).not.toMatch(/private@example|Private conversation/);
    expect(brief.sections).toHaveLength(6);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_eddy_morning_sales_brief");
  });

  it.each([
    {error:{message:"secret schema"},data:sample},
    {data:{...sample,version:2}},
    {data:{...sample,sections:{inquiries:null}}},
    {data:{...sample,sections:{sales:{total:1,cards:[]}}}},
    {data:{...sample,sections:{inquiries:{total:1,cards:[]}}}},
    {data:{...sample,sections:{research:sample.sections.proposals}}},
    {data:{...sample,asOf:"missing"}},
    null,
  ])("does not turn failures or incompatible evidence into zero totals",async result=>{
    enable();
    const brief = await loadSalesBrief({user:owner,db:{rpc:async()=>{
      if (!result) throw new Error("secret connection");
      return result;
    }}});
    expect(brief).toEqual({ready:false});
  });
});
