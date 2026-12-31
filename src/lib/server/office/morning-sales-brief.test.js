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
