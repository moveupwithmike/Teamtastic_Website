// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadMarketing } from "@/lib/server/office/connected-marketing";
import OfficeNavigation from "../office-navigation";
import Page from "./page";

vi.mock("server-only", () => ({}));
const { office } = vi.hoisted(() => ({ office: vi.fn() }));
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb: office }));
vi.mock("next/navigation", () => ({ usePathname: () => "/office/connected-marketing", notFound: () => { throw Error("404"); } }));
const rpc = vi.fn();
const context = { user: { id:"owner" }, db: { rpc } };
const asOf = "2027-01-01T15:00:00Z";
const metrics = { days: 0, visits: 8, engaged: 4, attempts: 3, captures: 2, verified: 1,
  scored: 1, appointments: 1, paidDeals: 1, deposits: 1, cents: 31000 };
function sample() {
  const items = Array.from({length:31},(_,i) => ({
    id: "11111111-2222-4444-8888-" + String(i).padStart(12,"0"),
    title: i === 30 ? "Spring" : "December plans", channel:"linkedin", target:"/events",
    status:"draft", revision:0, valid:true, collision:false, linked:false, copy: i===30 ? "Hello" : "Holiday group "+i%6,
    created:"2026-12-02T12:00:00Z", published:null, metrics:null, campaign:"winter",
    private_field:"do not serialize",
  }));
  return { version:1, since:"2026-12-04T00:00:00Z", until:"2027-01-01T00:00:00Z",
    expected:31, asOf, items, verified:1, unattributed:1 };
}
beforeEach(() => {
  vi.stubEnv("EDDY_MARKETING_ENABLED","true");
  vi.stubEnv("EDDY_MARKETING_OWNER_ID","owner");
  vi.spyOn(Date,"now").mockReturnValue(Date.parse(asOf));
  vi.stubGlobal("fetch",vi.fn(() => { throw Error("no provider calls"); }));
  office.mockResolvedValue(context);
  rpc.mockResolvedValue({ data:sample() });
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("requires an independent verified owner before any read",async()=>{
  for (const user of [null,{}, {id:"other"}, {id:"owner",is_anonymous:true}]) {
    office.mockResolvedValueOnce({ ...context,user });
    await expect(Page()).rejects.toThrow("404");
  }
  vi.stubEnv("EDDY_SALES_BRIEF_ENABLED","true");
  vi.stubEnv("EDDY_RETENTION_ENABLED","true");
  vi.stubEnv("EDDY_MARKETING_ENABLED",undefined);
  await expect(Page()).rejects.toThrow("404");
  expect(rpc).not.toHaveBeenCalled();
  expect(renderToStaticMarkup(<OfficeNavigation showResearch showRetention/>)).not.toContain("connected-marketing");
  expect(renderToStaticMarkup(<OfficeNavigation showMarketing/>).match(/href="\/office\/connected-marketing"/g)).toHaveLength(2);
});
it("keeps all variants, flags missing links and seasonality, and reports no publication as unmeasured",async()=>{
  const result=await loadMarketing(context);
  expect(rpc.mock.calls).toEqual([["get_eddy_connected_marketing",{},{get:true}]]);
  expect(result).toMatchObject({ ready:true, inventory:31, drafts:31, missing:31, measured:0, unattributed:1 });
  if (!("rows" in result)) throw Error("Missing rows");
  expect(result.rows).toHaveLength(7);
  expect(result.rows[0].variants).toHaveLength(5);
  expect(result.rows[0].variants[0].stale).toBe(true);
  expect(new Set(result.rows.flatMap(g=>g.variants.map(v=>v.previewKey))).size).toBe(31);
  const html=renderToStaticMarkup(await Page());
  expect(html).toContain("Performance is unmeasured");
  expect(html).toContain("Tracked link missing");
  expect(html).not.toMatch(/<a |<button|<form|<input|<script|11111111-|do not serialize|\$0\.00/);
});
it("normalizes whitespace, keeps channels and paths distinct and versions tracking previews",async()=>{
  async function read(data) {
    rpc.mockResolvedValueOnce({ data });
    const result=await loadMarketing(context);
    if (!("rows" in result)) throw Error("Missing rows");
    return result.rows;
  }
  const data=sample();
  data.items[0].copy=" HOLIDAY   Group 0 ";
  const rows=await read(data);
  expect(rows).toHaveLength(7);
  const before=rows[0].variants[0].previewKey;
  expect((await read(data))[0].variants[0].previewKey).toBe(before);
  data.items[0].revision++;
  expect((await read(data))[0].variants[0].previewKey).not.toBe(before);
  data.items[0].channel="newsletter";
  data.items[1].target="/pricing";
  expect(await read(data)).toHaveLength(9);
});
it("shows direct records separately from absent snapshots and redacts links and addresses",async()=>{
  const data=sample();
  data.unattributed=0;
  Object.assign(data.items[0],{status:"published",published:"2026-12-08T14:00:00Z", linked:true, metrics,
    copy:"test@example.org https://example.org/secret?token=private"});
  rpc.mockResolvedValueOnce({ data });
  const html=renderToStaticMarkup(await Page());
  expect(html).toContain("No saved daily snapshots");
  expect(html).toContain("$310.00");
  expect(html).not.toMatch(/example.org|token=|test@/);
});
it("excludes duplicate tracking keys",async()=>{
  const data=sample();
  for(const item of data.items.slice(0,2)) Object.assign(item,{valid:false, collision:true, linked:true});
  rpc.mockResolvedValueOnce({ data });
  expect(await loadMarketing(context)).toMatchObject({ ready:true, collisions:2, measured:0 });
});
it.each([
  d=>d.items.pop(),d=>{d.items[0]=d.items[1];},d=>{d.asOf="2026-12-31T15:00:00Z";},
  d=>{d.verified=2;},d=>{d.items[0].metrics=metrics;},d=>{d.items[0].collision=true;},
  d=>{d.items[0].status="sent";},d=>{d.items[0].target="https://bad.example";},
  d=>{d.until=d.since;},d=>{d.items[0].linked="false";},
])("rejects incomplete or inconsistent evidence %#",async change=>{
  const data=sample();
  change(data);
  rpc.mockResolvedValueOnce({data});
  expect(await loadMarketing(context)).toEqual({ready:false});
});
it("never presents a failed read as a zero",async()=>{
  rpc.mockRejectedValueOnce(Error("secret"));
  const html=renderToStaticMarkup(await Page());
  expect(html).toContain("Marketing evidence unavailable");
  expect(html).not.toMatch(/secret|No saved messages/);
});
it("shows a measured zero separately from missing coverage",async()=>{
  const data=sample();
  const empty = Object.fromEntries(Object.keys(metrics).map(k=>[k, k==="days" ? 8 : 0]));
  Object.assign(data.items[0],{status:"published",published:"2026-12-08T14:00:00Z",linked:true,metrics:empty});
  rpc.mockResolvedValueOnce({data});
  const html=renderToStaticMarkup(await Page());
  expect(html).toContain("8 days with saved snapshots");
  expect(html).toContain("$0.00");
  expect(html).not.toContain("Performance is unmeasured");
});
it("rejects incomplete counts, pre-publication credit and negative totals",async()=>{
  for (const override of [{ published:"2026-11-30T10:00:00Z" }, { linked:false },
    { metrics:{...metrics, days:29} }, { metrics:{...metrics, cents:-1} }, { metrics:{...metrics, scored:2} }]) {
    const data=sample();
    data.unattributed=0;
    Object.assign(data.items[0],{status:"published",published:"2026-12-08T14:00:00Z",linked:true,metrics},override);
    rpc.mockResolvedValueOnce({data});
    expect(await loadMarketing(context)).toEqual({ready:false});
  }
});

it.each([
  {verified:0,scored:0,appointments:1,paidDeals:0,deposits:0,cents:0},
  {verified:0,scored:0,appointments:0,paidDeals:1,deposits:1,cents:20000},
  {verified:1,scored:1,appointments:0,paidDeals:0,deposits:1,cents:0},
  {verified:1,scored:0,appointments:0,paidDeals:0,deposits:0,cents:20000},
])("rejects attributed outcomes without the supporting inquiry or deal %#",async outcomes=>{
  const data=sample();
  data.unattributed=data.verified-outcomes.verified;
  Object.assign(data.items[0],{status:"published",published:"2026-12-08T14:00:00Z",
    linked:true,metrics:{...metrics,...outcomes}});
  rpc.mockResolvedValueOnce({data});
  expect(await loadMarketing(context)).toEqual({ready:false});
});

it("allows several appointments and paid deals for a single verified inquiry",async()=>{
  const data=sample();
  data.unattributed=0;
  Object.assign(data.items[0],{status:"published",published:"2026-12-08T14:00:00Z",
    linked:true,metrics:{...metrics,appointments:3,paidDeals:2}});
  rpc.mockResolvedValueOnce({data});
  expect(await loadMarketing(context)).toMatchObject({ready:true,totals:{appointments:3,paidDeals:2}});
});

it("keeps a disabled dashboard hidden even if article and conversion review are set",async()=>{
  vi.stubEnv("EDDY_MARKETING_ENABLED","false");
  vi.stubEnv("EDDY_MARKETING_ARTICLES_ENABLED","true");
  vi.stubEnv("EDDY_MARKETING_CONVERSION_ENABLED","true");
  await expect(Page()).rejects.toThrow("404");
  expect(rpc).not.toHaveBeenCalled();
});
