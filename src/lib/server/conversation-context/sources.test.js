// @vitest-environment node
import { expect,it,vi } from "vitest";
import { createSelectReader,SOURCES } from "./sources";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
it("uses only explicit select/filter/order/range operations",async()=>{
 let operations=[];const db=createSupabaseAdminMock({tables:{messages:({calls})=>{operations=calls;return {data:[],error:null,count:0};}}});
 expect(await createSelectReader(/** @type {any} */ (db)).read({table:"messages",equals:{prospect_id:"fictional"},offset:0,limit:250})).toEqual({rows:[],totalRows:0});
 expect(operations.map(c=>c.method)).toEqual(["select","eq","order","range"]);expect(operations[0].args[0]).toBe(SOURCES.messages.columns);expect(operations.some(c=>c.method==="insert")).toBe(false);expect(db.rpc).not.toHaveBeenCalled();
});
it.each([{table:"messages",equals:{}},{table:"messages",equals:{company_id:"x"}},{table:"auth.users",equals:{id:"x"}},{table:"messages",equals:{prospect_id:"x"},limit:501},{table:"messages",equals:{prospect_id:"x"},offset:-1}])("rejects broad/unknown reads or invalid bounds before access",async spec=>{const db=createSupabaseAdminMock();expect((await createSelectReader(/** @type {any} */ (db)).read({offset:0,limit:250,...spec})).failed).toBe(true);expect(db.from).not.toHaveBeenCalled();});
it("fails closed on thrown, malformed or rejected database reads",async()=>{
 for(const result of [{data:null,error:{message:"secret"}},{data:{not:"array"},error:null},{data:[null],error:null}]){const db=createSupabaseAdminMock({tables:{messages:result}});expect((await createSelectReader(/** @type {any} */ (db)).read({table:"messages",equals:{prospect_id:"x"},offset:0,limit:10})).failed).toBe(true);}
 const db={from:vi.fn(()=>{throw Error("private details");})};expect((await createSelectReader(/** @type {any} */ (db)).read({table:"messages",equals:{prospect_id:"x"},offset:0,limit:10})).failed).toBe(true);
});
