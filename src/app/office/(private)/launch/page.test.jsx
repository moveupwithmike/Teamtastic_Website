// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import LaunchPage from "./page";
import ActivationPage from "../activation/page";
import FinalPage from "../final-certification/page";

const office=vi.hoisted(()=>vi.fn());
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/office-auth",()=>({getOfficeDb:office}));
vi.mock("../../actions",()=>({
  transitionB2bLaunch:vi.fn(),recordFinalCertificationAttestation:vi.fn(),
  refreshFinalCertification:vi.fn(),signOffFinalCertification:vi.fn(),
}));
vi.mock("../final-certification/actions",()=>({sendOwnerLaunchTest:vi.fn(),checkOwnerLaunchReply:vi.fn()}));

function fixture(guard) {
  const ok=(data)=>({data,error:null});
  const empty={...ok([]),count:0};
  const db=createSupabaseAdminMock({
    tables:{
      system_config:ok({master_enabled:true,daily_report_enabled:true}),
      conversion_health_runs:ok({status:"healthy"}),
      notification_deliveries:empty,eddy_sales_leads:empty,eddy_sales_deals:empty,
      eddy_sales_tasks:empty,production_incidents:empty,
      mailbox_sync_state:ok({status:"healthy"}),daily_growth_agendas:ok({}),
      launch_readiness_snapshots:ok({status:"ready",blocker_count:0,warning_count:0}),
      b2b_launch_state:ok({phase:"off"}),
      final_production_certifications:ok({id:"r",status:guard?.state??"passed"}),
      b2b_certification_runs:ok({status:"passed"}),
      final_certification_observations:{...empty,count:984}
    },
    rpc:{get_eddy_release_guard:ok(guard)}
  });
  office.mockResolvedValue({db});
  return db;
}
const evidence=()=>({version:1,asOf:new Date().toISOString(),run:"r",state:"ready_for_signoff",
  signed:false,watchClear:true,incidents:0,deals:0,overdue:0,problems:["stripe"]});

it("blocks all three surfaces despite a green snapshot and a signable legacy status",async()=>{
  const db=fixture(evidence());
  const launch=renderToStaticMarkup(await LaunchPage());
  expect(launch).toContain("Not ready to launch");
  expect(launch).toContain("Scheduler evidence");
  expect(launch).toContain("Protected scheduler report unavailable");
  expect(launch).toContain("Stripe verification evidence");
  const activation=renderToStaticMarkup(await ActivationPage({searchParams:Promise.resolve({})}));
  expect(activation).toContain("Activation on hold");
  expect(activation).toMatch(/<button disabled=""[^>]*>Begin inbound pilot/);
  expect(activation).toContain("Emergency pause");
  const final=renderToStaticMarkup(await FinalPage({searchParams:Promise.resolve({})}));
  expect(final).not.toContain("Sign off launch readiness");
  expect(final).toContain("984");
  expect(db.rpc).toHaveBeenCalledTimes(4);
  expect(db.rpc).toHaveBeenCalledWith("get_eddy_protected_scheduler_monitor",{},{get:true});
  expect(db.rpc).toHaveBeenCalledWith("get_eddy_release_guard",{},{get:true});
  expect(db.rpc.mock.calls.every(([name])=>["get_eddy_release_guard","get_eddy_protected_scheduler_monitor"].includes(name))).toBe(true);
});

it("withholds activation on read failures and counts only the selected run",async()=>{
  const db=fixture(null);
  expect(renderToStaticMarkup(await ActivationPage({searchParams:Promise.resolve({})}))).toContain("Activation on hold");
  expect(renderToStaticMarkup(await FinalPage({searchParams:Promise.resolve({})}))).toContain("Release evidence is unavailable");
  const at=db.from.mock.calls.findIndex(([name])=>name==="final_certification_observations");
  expect(db.from.mock.results[at].value.eq).toHaveBeenCalledWith("certification_id","r");
});
