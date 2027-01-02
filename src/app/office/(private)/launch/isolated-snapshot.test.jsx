// @vitest-environment node
import {readFileSync} from "node:fs";
import {it,expect,vi} from "vitest";
import {loadSchedulerMonitor} from "@/lib/server/office/scheduler-monitor";
import {exercise} from "../../../../../scripts/eddy-scheduler/isolation/scenarios.mjs";
vi.mock("server-only",()=>({}));

it("reads only the owner summary, then blocks on loss of trust without trying cron",async()=>{
  const file="supabase/migrations/20270101194000_eddy_scheduler_evidence.sql";
  const jobs=[...readFileSync(file,"utf8").matchAll(/^  \('([a-z-]+)', '/gm)].map(m=>m[1]);
  const now=Date.now(),asOf=new Date(now).toISOString();
  const report={version:1,asOf,complete24h:true,blocked:false,failed24h:0,
    rows:jobs.map(name=>({name,state:"current",failedAt:null,succeededAt:asOf,startup:0,execution:0,unknown:0}))};
  const r=exercise(jobs,now);
  const client={rpc:vi.fn(r.office.rpc)};
  expect((await loadSchedulerMonitor(client)).status).toBe("blocker");
  r.warm();
  expect(r.owner.publish(r.policy,report)).toBe(true);
  const read=await loadSchedulerMonitor(client);
  expect(read.status).toBe("pass");
  expect(read.rows).toHaveLength(16);
  r.policy.roles.service_role.cronUsage=true;
  expect(r.owner.observe(r.policy)).toBe(false);
  expect((await loadSchedulerMonitor(client)).status).toBe("blocker");
  expect(client.rpc.mock.calls).toEqual(Array(3).fill(["get_eddy_protected_scheduler_monitor",{},{get:true}]));
});
