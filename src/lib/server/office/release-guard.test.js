// @vitest-environment node
import { it, expect, vi } from "vitest";
import { afterEach as restoreEnv, beforeEach as ownerEnv } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { guardedReadiness, loadReleaseGuard, releaseDecision } from "./release-guard";
import { transitionB2bLaunch } from "./launch";
import { signOffFinalCertification } from "./certification";

const {admin}=vi.hoisted(()=>({admin:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/supabase-admin",()=>({getSupabaseAdmin:admin}));
vi.mock("@/lib/server/office-auth",()=>({requireOfficeUser:async()=>({id:"owner",email:"owner@example.invalid"})}));
vi.mock("./shared",()=>({audit:vi.fn(),clean:v=>String(v??"")}));
vi.mock("next/navigation",()=>({redirect:url=>{throw Error(url);}}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));

const snapshot={data:{status:"ready",blocker_count:0,warning_count:0}};
function evidence(changes={}) {
  return {version:1,asOf:new Date().toISOString(),run:"current",state:"passed",signed:true,
    watchClear:true,incidents:0,overdue:0,deals:0,problems:[],...changes};
}
function setup(data,receipt={passed:true,certification_id:"current"}) {
  const db=createSupabaseAdminMock({rpc:{
    get_eddy_release_guard:{data,error:null},
    sign_off_final_production_certification:{data:receipt,error:null},
    transition_b2b_launch:{data:{changed:true},error:null},
    recover_eddy_b2b_launch:({p_action})=>({data:{version:1,changed:true,
      phase:p_action==="pause"?"paused":"rolled_back",config:{master_enabled:false,
      prospecting_enabled:false,proposal_email_enabled:false,sequence_followups_enabled:false,
      outbound_auto_paused:true}},error:null})
  }});
  admin.mockReturnValue(db);
  return db;
}

it("rejects the green legacy snapshot when the observation, Stripe and operational checks fail",async()=>{
  const db=setup(evidence({state:"running",signed:false,overdue:3,incidents:16,
    problems:["observation","stripe","core_jobs","tasks","incidents","scheduler"]}));
  const result=await guardedReadiness(db,snapshot);
  expect(result.data.status).toBe("blocked");
  expect(result.data.checks.some(c=>c.detail.includes("Stripe"))).toBe(true);
  expect(db.rpc).toHaveBeenCalledWith("get_eddy_release_guard",{},{get:true});
  expect(db.from).not.toHaveBeenCalled();
});

it.each([
  {version:2},{state:"running"},{signed:false},{run:null},{watchClear:false},
  {overdue:1},{incidents:1},{deals:1},{problems:["missing"]},{problems:["scheduler"]},
  {problems:["core_jobs"]},{problems:["observation"]},{problems:["stripe"]},
  {asOf:"invalid"},{asOf:"2100-01-01T00:00:00Z"},{asOf:"2020-01-01T00:00:00Z"},
])("never authorizes activation with missing or conflicting evidence %j",change=>{
  expect(releaseDecision(evidence(change)).canActivate).toBe(false);
});

it("leaves a failed closed read with no raw exception in the UI",async()=>{
  const guard=await loadReleaseGuard({rpc:()=>{throw Error("private exception");}});
  expect(guard.canActivate).toBe(false);
  expect(guard.canSign).toBe(false);
  expect(JSON.stringify(guard)).not.toContain("private exception");
});

it.each(["begin_pilot","enable_proposals","enable_outbound"])("blocks %s on an unavailable check",async action=>{
  const db=setup(null);
  await expect(transitionB2bLaunch({get:()=>action})).rejects.toThrow("launch_readiness_blocked");
  expect(db.rpc.mock.calls.map(x=>x[0])).toEqual(["get_eddy_release_guard"]);
});

it.each(["pause","rollback"])("emergency %s remains available when the monitor is unavailable",async action=>{
  const db=setup(null);
  await expect(transitionB2bLaunch({get:()=>action})).rejects.toThrow("success="+action);
  expect(db.rpc.mock.calls.map(x=>x[0])).toEqual(["recover_eddy_b2b_launch"]);
});

it("checks current certification identity and requires a matching positive receipt",async()=>{
  const ready=evidence({state:"ready_for_signoff",signed:false});
  expect(releaseDecision(ready)).toMatchObject({canSign:true,canActivate:false});
  const db=setup(ready);
  await expect(signOffFinalCertification({get:()=>"old"})).rejects.toThrow("signoff_blocked");
  expect(db.rpc).toHaveBeenCalledTimes(1);
  await expect(signOffFinalCertification({get:()=>"current"})).rejects.toThrow("success=signed_off");
  setup(ready,{passed:true,certification_id:"old"});
  await expect(signOffFinalCertification({get:()=>"current"})).rejects.toThrow("signoff_blocked");
});

ownerEnv(()=>{ vi.stubEnv("EDDY_SALES_BRIEF_OWNER_ID","owner"); vi.stubEnv("EDDY_RETENTION_OWNER_ID","owner"); });
restoreEnv(()=>vi.unstubAllEnvs());
