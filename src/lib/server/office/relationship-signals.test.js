// @vitest-environment node
import {beforeEach,describe,expect,it,vi} from "vitest";
import {createSupabaseAdminMock} from "@/test/supabase-admin-mock";
const m=vi.hoisted(()=>({admin:vi.fn(),auth:vi.fn(),audit:vi.fn()}));
vi.mock("@/lib/server/supabase-admin",()=>({getSupabaseAdmin:()=>m.admin()}));
vi.mock("@/lib/server/office-auth",()=>({requireOfficeUser:()=>m.auth()}));
vi.mock("next/navigation",()=>({redirect:path=>{throw Error(`REDIRECT:${path}`);}}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("./shared",()=>({audit:(...args)=>m.audit(...args),clean:v=>String(v||"")}));
import {configureWarmRelationshipSignals,retryWarmRelationshipQueue,recordWarmRelationshipSignal} from "./relationship-signals";
const form=(enabled=true,days="90")=>({get:key=>key==="enabled"?(enabled?"on":null):days});
function setup({settings={id:true,warm_relationship_signals_enabled:true},settingsError=null,result={queued:2},rpcError=null,throws=false}={}) {
 const writes=[];const db=createSupabaseAdminMock({tables:{system_config:({calls})=>{const write=calls.find(c=>c.method==="update");if(write)writes.push(write.args[0]);return{data:settings,error:settingsError};}},rpc:{queue_closed_lost_reactivations:()=>{if(throws)throw Error("Private queue error");return{data:result,error:rpcError};}}});m.admin.mockReturnValue(db);return{db,writes};
}
beforeEach(()=>{vi.clearAllMocks();m.auth.mockResolvedValue({email:"owner@example.com"});});
describe("warm settings report queue outcomes",()=>{
 it.each([
  ["rpc_error",{rpcError:{message:"Private queue error"}},"settings_saved_queue_failed","failed"],
  ["rpc_throw",{throws:true},"settings_saved_queue_failed","failed"],
  ["missing_receipt",{result:null},"settings_saved_queue_failed","failed"],
  ["invalid_count",{result:{queued:-1}},"settings_saved_queue_failed","failed"],
  ["paused",{result:{queued:0,reason:"warm_relationship_signals_disabled"}},"settings_saved_queue_paused","blocked"],
 ])("%s is not reported as settings success",async(_label,options,code,outcome)=>{
  const{db,writes}=setup(options);await expect(configureWarmRelationshipSignals(form())).rejects.toThrow(`REDIRECT:/office/warm-signals?error=${code}`);
  expect(writes).toHaveLength(1);expect(db.rpc).toHaveBeenCalledOnce();
  expect(m.audit).toHaveBeenCalledWith("configure_warm_relationship_signals",expect.anything(),expect.objectContaining({settings_saved:true,queue:expect.objectContaining({ok:false}),automatic_sending:false}),null,outcome,expect.any(String));
 });
 it.each([0,2])("confirms a valid queue receipt of %s",async queued=>{
  setup({result:{queued}});await expect(configureWarmRelationshipSignals(form())).rejects.toThrow("REDIRECT:/office/warm-signals?success=settings_saved");expect(m.audit.mock.calls[0][4]).toBe("completed");
 });
 it.each([{settings:null},{settingsError:{message:"Save failed"}}])("does not run queue after an unconfirmed settings update",async options=>{
  const{db}=setup(options);await expect(configureWarmRelationshipSignals(form())).rejects.toThrow("REDIRECT:/office/warm-signals?error=settings_failed");expect(db.rpc).not.toHaveBeenCalled();expect(m.audit.mock.calls[0][2].settings_saved).toBe(false);
 });
 it("saving paused settings never runs the queue",async()=>{
  const{db,writes}=setup();await expect(configureWarmRelationshipSignals(form(false))).rejects.toThrow("REDIRECT:/office/warm-signals?success=settings_saved");expect(db.rpc).not.toHaveBeenCalled();expect(writes[0].warm_relationship_signals_enabled).toBe(false);
 });
});
describe("warm queue retry",()=>{
 it("retries after failure without rewriting settings",async()=>{
  const{db,writes}=setup();db.rpc.mockResolvedValueOnce({data:null,error:{message:"Unavailable"}}).mockResolvedValueOnce({data:{queued:2},error:null}).mockResolvedValueOnce({data:{queued:0},error:null});
  await expect(retryWarmRelationshipQueue()).rejects.toThrow("REDIRECT:/office/warm-signals?error=queue_failed");
  await expect(retryWarmRelationshipQueue()).rejects.toThrow("REDIRECT:/office/warm-signals?success=queue_refreshed:2");
  await expect(retryWarmRelationshipQueue()).rejects.toThrow("REDIRECT:/office/warm-signals?success=queue_refreshed:0");
  expect(writes).toHaveLength(0);expect(db.rpc.mock.calls.every(c=>c[0]==="queue_closed_lost_reactivations")).toBe(true);expect(m.audit.mock.calls.at(-1)[2].settings_changed).toBe(false);
 });
 it.each([
  [{settings:{id:true,warm_relationship_signals_enabled:false}},"queue_paused"],
  [{settings:null},"queue_settings_unavailable"],
  [{settingsError:{message:"Unreadable"}},"queue_settings_unavailable"],
 ])("does not run the queue when paused or configuration unavailable",async(options,code)=>{
  const{db,writes}=setup(options);await expect(retryWarmRelationshipQueue()).rejects.toThrow(`REDIRECT:/office/warm-signals?error=${code}`);expect(db.rpc).not.toHaveBeenCalled();expect(writes).toHaveLength(0);
 });
 it.each([configureWarmRelationshipSignals,retryWarmRelationshipQueue])("requires Office authorization before any database access",async action=>{
  m.auth.mockRejectedValue(Error("Not authorised"));await expect(action(form())).rejects.toThrow("Not authorised");expect(m.admin).not.toHaveBeenCalled();
 });
});

describe("manual warm suppression result",()=>{
 it("reports a blocked contact without changing configuration or claiming a task was saved",async()=>{
  const db=createSupabaseAdminMock({rpc:{record_warm_relationship_signal:{data:{recorded:false,reason:"suppressed_or_ineligible_prospect",send_enabled:false},error:null}}});m.admin.mockReturnValue(db);
  const fields={prospect_id:"11111111-1111-4111-8111-111111111111",signal_type:"job_change",evidence:"QA trusted signal"};
  await expect(recordWarmRelationshipSignal({get:k=>fields[k]||""})).rejects.toThrow("REDIRECT:/office/warm-signals?error=suppressed_or_ineligible_prospect");
  expect(db.rpc).toHaveBeenCalledOnce();expect(db.from).not.toHaveBeenCalled();
  expect(m.audit).toHaveBeenCalledWith("record_warm_relationship_signal",expect.anything(),expect.objectContaining({automatic_sending:false}),fields.prospect_id,"blocked","suppressed_or_ineligible_prospect");
 });
});

it("refuses manual reactivation without verified deal evidence", async () => {
  const db = createSupabaseAdminMock({});
  m.admin.mockReturnValue(db);
  const data = new FormData();
  data.set("signal_type", "closed_lost_reactivation");
  data.set("prospect_id", "person");
  data.set("evidence", "No linked deal");
  await expect(recordWarmRelationshipSignal(data)).rejects.toThrow("invalid_signal");
  expect(db.rpc).not.toHaveBeenCalled();
});
