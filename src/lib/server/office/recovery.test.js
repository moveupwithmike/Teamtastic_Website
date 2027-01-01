// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { transitionB2bLaunch } from "./launch";
import { updateSystemConfig } from "./configuration";
import { resumeOutboundAfterDeliverabilityReview } from "./deliverability";

const {admin,auth,audit}=vi.hoisted(()=>({admin:vi.fn(),auth:vi.fn(),audit:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/supabase-admin",()=>({getSupabaseAdmin:admin}));
vi.mock("@/lib/server/office-auth",()=>({requireOfficeUser:auth}));
vi.mock("next/navigation",()=>({redirect:url=>{throw Error(url);}}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("./shared",()=>({audit,clean:v=>String(v??"")}));

const actor={id:"owner",email:"owner@example.invalid"};
const form=(fields)=>({get:key=>fields[key]??null});
const recovery=(action)=>transitionB2bLaunch(form({launch_action:action,p_actor:"forged"}));
const review=form({domains_confirmed:"on",failures_reviewed:"on",suppressions_reviewed:"on"});
const config={master_enabled:false,proposal_email_enabled:false,prospecting_enabled:false,sequence_followups_enabled:false,outbound_auto_paused:true};
const receipt={version:1,phase:"rolled_back",changed:true,config};
const setup=(value)=>{
  const db=createSupabaseAdminMock({rpc:{recover_eddy_b2b_launch:value,eddy_reviewed_resume:value}});
  admin.mockReturnValue(db);
  return db;
};
beforeEach(()=>{
  vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID",actor.id);
  vi.stubEnv("EDDY_RETENTION_OWNER_ID",actor.id);
  auth.mockResolvedValue(actor);
});
afterEach(()=>vi.unstubAllEnvs());

it("keeps emergency pause available to Office admins when no pilot owner or evidence is available",async()=>{
  vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID","");
  vi.stubEnv("EDDY_RETENTION_OWNER_ID","");
  auth.mockResolvedValue({id:"admin",email:"admin@example.invalid"});
  const db=setup({data:{...receipt,phase:"paused"},error:null});
  await expect(recovery("pause")).rejects.toThrow("success=pause");
  expect(db.rpc.mock.calls).toEqual([["recover_eddy_b2b_launch",{p_actor:"admin@example.invalid",p_action:"pause",p_reason:null}]]);
});
it.each(["rollback","begin_pilot","enable_outbound","enable_proposals"])("blocks authenticated non-owner %s",async action=>{
  auth.mockResolvedValue({...actor,id:"admin"});
  await expect(recovery(action)).rejects.toThrow("launch_owner_required");
  expect(admin).not.toHaveBeenCalled();
});
it.each(["none","conflict","anonymous"])("fails closed for %s identity",async key=>{
  if(key==="none"){vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID","");vi.stubEnv("EDDY_RETENTION_OWNER_ID","");}
  if(key==="conflict")vi.stubEnv("EDDY_RETENTION_OWNER_ID","other");
  if(key==="anonymous")auth.mockResolvedValue({...actor,is_anonymous:true});
  await expect(recovery("rollback")).rejects.toThrow("launch_owner_required");
  await expect(resumeOutboundAfterDeliverabilityReview(review)).rejects.toThrow("launch_owner_required");
  await expect(updateSystemConfig(form({settings_scope:"proposal",daily_proposal_cap:"5"}))).rejects.toThrow("launch_owner_required");
  expect(admin).not.toHaveBeenCalled();
});
it("never treats a missing recovery RPC as permission to call the old one",async()=>{
  const db=setup({data:null,error:{message:"private fault"}});
  await expect(recovery("rollback")).rejects.toThrow("rollback_unconfirmed");
  expect(db.rpc.mock.calls.map(row=>row[0])).toEqual(["recover_eddy_b2b_launch"]);
  expect(JSON.stringify(audit.mock.calls)).not.toContain("private fault");
});
it("keeps an interrupted pause unconfirmed even if audit fails",async()=>{
  const db=setup(()=>{throw Error("private fault");});
  audit.mockRejectedValueOnce(Error("audit offline"));
  await expect(recovery("pause")).rejects.toThrow("pause_unconfirmed");
  expect(db.rpc).toHaveBeenCalledTimes(1);
});
it.each(["unsafe_rollback_requires_review","rollback_snapshot_invalid"])("shows a specific rollback rejection for %s",async reason=>{
  setup({data:{changed:false,reason},error:null});
  await expect(recovery("rollback")).rejects.toThrow("error="+reason);
});
it.each([{version:2},{phase:"live"},{changed:false},{config:null},{config:{...config,prospecting_enabled:true}}])("rejects inconsistent rollback receipt %j",async delta=>{
  setup({data:{...receipt,...delta},error:null});
  await expect(recovery("rollback")).rejects.toThrow("rollback_unconfirmed");
});
it("requires master off for emergency pause",async()=>{
  setup({data:{...receipt,phase:"paused",config:{...config,master_enabled:true}},error:null});
  await expect(recovery("pause")).rejects.toThrow("pause_unconfirmed");
});
it.each(["resume_sending","prospecting_enabled","proposal_email_enabled","sequence_followups_enabled"])("rejects legacy or forged Settings switch %s",async key=>{
  const db=setup(null);
  await expect(updateSystemConfig(form({settings_scope:"proposal",daily_proposal_cap:"5",[key]:"on"}))).rejects.toThrow("controlled_activation_required");
  expect(db.from).not.toHaveBeenCalled();
});
it("allows an owner to reduce a cap and explicitly disable both sales flags with a conditional write",async()=>{
  const writes=[];
  const db=createSupabaseAdminMock({tables:{system_config:({calls})=>{writes.push(calls);return {data:{id:true},error:null};}}});
  admin.mockReturnValue(db);
  await expect(updateSystemConfig(form({settings_scope:"prospecting",daily_prospecting_cap:"3",disable_prospecting:"on",prospecting_from_email:"owner@example.invalid"}))).rejects.toThrow("settings?success=1");
  expect(writes[0]).toContainEqual({method:"gte",args:["daily_prospecting_cap",3]});
  const update=writes[0].find(row=>row.method==="update").args[0];
  expect(update).toMatchObject({prospecting_enabled:false,sequence_followups_enabled:false});
  expect(update).not.toHaveProperty("outbound_auto_paused");
});
it.each([{data:{changed:false,reason:"resume_requires_off"},expected:"resume_requires_off"},
  {data:{changed:false,reason:"threshold_still_exceeded"},expected:"threshold_still_exceeded"},
  {data:{changed:true},expected:"resume_failed"},{data:null,expected:"resume_failed"}])("does not clear the hold on refused or missing evidence %j",async row=>{
  const db=setup({data:row.data,error:null});
  await expect(resumeOutboundAfterDeliverabilityReview(review)).rejects.toThrow("error="+row.expected);
  expect(db.from).not.toHaveBeenCalled();
});

const sql=readFileSync("supabase/migrations/20270101195000_eddy_safe_recovery.sql","utf8");
const body=sql.split("$recovery$")[1];
it("keeps recovery ahead of readiness and ignores stale off labels",()=>{
  expect(body).not.toMatch(/get_launch_readiness|get_eddy_release_guard|already_off/);
  expect(body).toMatch(/if p_action='pause' then[\s\S]*master_enabled=false,proposal_email_enabled=false,\s*prospecting_enabled=false,sequence_followups_enabled=false/);
  expect(sql).toContain("return public.recover_eddy_b2b_launch(p_action,p_actor,p_reason)");
});
it("validates raw snapshot types and binds history before any rollback cast",()=>{
  const rollback=body.split("target := 'rolled_back';")[1];
  expect(rollback).toMatch(/jsonb_typeof\(prior->k\)[\s\S]*h.before_config=prior[\s\S]*unsafe_rollback_requires_review[\s\S]*update public.system_config/);
  expect(rollback).not.toMatch(/set [^;]*(daily_report_enabled|gmail_ingestion_enabled|daily_prospecting_cap)=/);
  expect(rollback).toContain("insert into public.b2b_launch_history");
});
it("limits recovery to server roles and protects pause clearance",()=>{
  for(const fn of ["recover_eddy_b2b_launch(text,text,text)","eddy_reviewed_resume(text,jsonb)","transition_b2b_launch(text,text,text,integer)"]){
    expect(sql).toContain("revoke all on function public."+fn+" from public,anon,authenticated");
    expect(sql).toContain("grant execute on function public."+fn+" to service_role");
  }
  expect(sql).toMatch(/old.outbound_auto_paused and not new.outbound_auto_paused/);
  expect(sql).toMatch(/resume_requires_off[\s\S]*check_outbound_deliverability\(\)[\s\S]*outbound_auto_paused=false/);
});
