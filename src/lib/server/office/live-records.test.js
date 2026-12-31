import { describe, expect, it } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { createLiveRecordFilter, loadRecordClassifications, loadOpenSalesTasks } from "./live-records";

const classifications = [
  { record_type: "prospect", record_id: "live", classification: "production", classified_at: null },
  { record_type: "prospect", record_id: "test", classification: "test_qa", classified_at: null },
  { record_type: "deal", record_id: "promoted", classification: "production", classified_at: "2026-09-08T12:00:00Z" },
];

describe("createLiveRecordFilter", () => {
  it("shows only production records created after the clean-start boundary", () => {
    const filter = createLiveRecordFilter({ classifications, reportingSince: "2026-09-07T12:00:00Z" });
    expect(filter.isLiveId("prospect", "live", "2026-09-08T12:00:00Z")).toBe(true);
    expect(filter.isLiveId("prospect", "live", "2026-09-06T12:00:00Z")).toBe(false);
    expect(filter.isLiveId("prospect", "test", "2026-09-08T12:00:00Z")).toBe(false);
    expect(filter.isLiveId("prospect", "missing", "2026-09-08T12:00:00Z")).toBe(false);
  });

  it("allows an older record deliberately promoted after the boundary", () => {
    const filter = createLiveRecordFilter({ classifications, reportingSince: "2026-09-07T12:00:00Z" });
    expect(filter.isLiveId("deal", "promoted", "2026-08-01T12:00:00Z")).toBe(true);
  });

  it("fails closed when classification data is unavailable", () => {
    const filter = createLiveRecordFilter({ classifications, ready: false });
    expect(filter.isLiveId("prospect", "live", "2026-09-08T12:00:00Z")).toBe(false);
    expect(filter.ready).toBe(false);
  });
});

describe("office reporting scope", () => {
  it("reads all pages even with a smaller server cap", async () => {
    const rows = Array.from({length:5101}, (_,i)=>({ record_type:"lead",record_id:String(i),classification:"production" }));
    const db = createSupabaseAdminMock({tables:{production_record_classification_status:({calls})=>{
      const [start,end]=calls.find(x=>x.method==="range").args;
      expect(calls.filter(x=>x.method==="order").map(x=>x.args[0])).toEqual(["record_type","record_id"]);
      return {data:rows.slice(start,Math.min(start+400,end+1)),count:rows.length,error:null};
    }}});
    expect((await loadRecordClassifications(db,["lead"])).data).toEqual(rows);
  });

  it.each(["duplicate","incomplete","error","changed count"])("fails closed on a %s page", async failure=>{
    let first=true;
    const db=createSupabaseAdminMock({tables:{production_record_classification_status:()=>{
      if(first){first=false;return {data:[classifications[0]],count:2,error:null};}
      return {data:failure==="incomplete"?[]:[classifications[failure==="duplicate"?0:1]],
        count:failure==="changed count"?3:2,error:failure==="error"};
    }}});
    expect(await loadRecordClassifications(db,["prospect"])).toEqual({data:null,error:true});
  });

  it.each([12,30])("requests the total before limiting to %i ranked tasks",async limit=>{
    const db=createSupabaseAdminMock({tables:{eddy_sales_tasks:({calls})=>{
      expect(calls[0].args[1]).toEqual({count:"exact"});
      expect(calls.map(x=>x.method)).toEqual(["select","in","order","order","order","limit"]);
      expect(calls.slice(2,5).map(x=>x.args[0])).toEqual(["sales_rank","due_at","id"]);
      expect(calls.at(-1).args).toEqual([limit]);
      return {data:[],count:130,error:null};
    }}});
    expect((await loadOpenSalesTasks(db,limit)).count).toBe(130);
  });
});
