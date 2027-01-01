// @vitest-environment node
import {readFileSync,readdirSync} from "node:fs";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,it,expect,vi} from "vitest";
import {loadSchedulerMonitor} from "@/lib/server/office/scheduler-monitor";
import SchedulerMonitor from "./scheduler-monitor";

vi.mock("server-only",()=>({}));

const path="supabase/migrations/";
const sql=readFileSync(path+readdirSync(path).find(name=>name.endsWith("_eddy_scheduler_monitor.sql")),"utf8");
const names=[...sql.matchAll(/^  \('([a-z-]+)', '/gm)].map(match=>match[1]);

function fixture() {
  const now=Date.now();
  const rows=names.map(name=>({name,state:"current",startup:0,execution:0,unknown:0,
    failedAt:null,succeededAt:new Date(now-1000).toISOString()}));
  return {version:1,asOf:new Date(now).toISOString(),blocked:false,failed24h:0,complete24h:true,rows};
}

const read=data=>loadSchedulerMonitor({rpc:async()=>({data})});
describe("scheduler evidence",()=>{
  it("reads one bounded, role-restricted snapshot and renders no action controls",async()=>{
    expect(sql).toMatch(/stable security invoker set search_path=''/);
    expect(sql).toMatch(/max\(runid\),0\)-150000/);
    expect(sql).toMatch(/revoke all [^;]+ from public,anon,authenticated,service_role/i);
    expect(sql).toMatch(/grant execute [^;]+ to service_role;/i);
    expect(sql).not.toMatch(/\b(insert|update|delete|truncate|command|schedule\s*\(|unschedule)\b/i);
    expect(names).toHaveLength(16);
    const data=fixture();
    Object.assign(data.rows[0],{command:"hidden",return_message:"sensitive"});
    const db={rpc:vi.fn().mockResolvedValue({data})};
    const monitor=await loadSchedulerMonitor(db);
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith("get_eddy_scheduler_monitor",{},{get:true});
    expect(monitor.status).toBe("pass");
    expect(JSON.stringify(monitor)).not.toMatch(/hidden|sensitive/);
    const html=renderToStaticMarkup(<SchedulerMonitor monitor={monitor}/>);
    expect(html).toContain("Check delivery records");
    expect(html).not.toMatch(/<button|<form/);
  });
  it.each(["missing","disabled","stale","changed","uncertain","awaiting","late","duplicate","unverified"])("blocks %s jobs",async state=>{
    const data=fixture();
    data.blocked=true;
    data.rows[6].state=state;
    if(state==="awaiting"){
      data.failed24h=1;
      Object.assign(data.rows[6],{startup:1,failedAt:data.asOf});
    }
    const monitor=await read(data);
    expect(monitor.status).toBe("blocker");
    expect(monitor.rows[0]).toMatchObject({blocked:true,label:"Daily growth agenda"});
  });
  it("keeps the revised reader restricted, preserves the inventory and hides operation details",async()=>{
    const source=readFileSync(path+"20270101194000_eddy_scheduler_evidence.sql","utf8");
    expect([...source.matchAll(/^  \('([a-z-]+)', '/gm)].map(match=>match[1])).toEqual(names);
    expect(source).toContain("stable security invoker set search_path=''");
    expect(source).toContain("from public,anon,authenticated,service_role;");
    expect(source).toContain("grant execute on function public.get_eddy_scheduler_monitor() to service_role;");
    expect(source).toContain("automation.eddy_verified_scheduler_receipts()");
    expect(source).not.toMatch(/\b(insert|update|delete|truncate|unschedule|execute\s+format)\b/i);
    const data=fixture();
    data.blocked=true;
    Object.assign(data.rows[8],{state:"unverified",operation:"private operation",run_id:1782001});
    const html=renderToStaticMarkup(<SchedulerMonitor monitor={await read(data)}/>);
    expect(html).toContain("Worker completion unverified");
    expect(html).not.toMatch(/private operation|1782001|<button|<form/);
    data.blocked=false;
    expect((await read(data)).status).toBe("blocker");
  });
  it("distinguishes failure types and requires a later success for recovery",async()=>{
    const data=fixture();
    data.failed24h=4;
    Object.assign(data.rows[0],{state:"recovered",startup:2,execution:1,unknown:1,
      failedAt:new Date(Date.now()-60000).toISOString()});
    const monitor=await read(data);
    expect(monitor.status).toBe("warning");
    expect(monitor.rows[0]).toMatchObject({startup:2,execution:1,unknown:1});
    data.rows[0].failedAt=data.asOf;
    expect((await read(data)).status).toBe("blocker");
  });
  it("fails closed without exposing RPC errors or trusting stale, partial or inconsistent summaries",async()=>{
    const rpc=vi.fn().mockRejectedValue(new Error("private"));
    const monitor=await loadSchedulerMonitor({rpc});
    expect(monitor.status).toBe("blocker");
    expect(renderToStaticMarkup(<SchedulerMonitor monitor={monitor}/>)).not.toContain("private");
    const data=fixture();
    for(const changes of [{asOf:new Date(0).toISOString()},{complete24h:false,blocked:true},
      {rows:data.rows.slice(1)},{rows:data.rows.map(()=>data.rows[0])},{failed24h:1},{version:5}]) {
      expect((await read({...data,...changes})).status).toBe("blocker");
    }
    data.rows[0].state="disabled";
    expect((await read(data)).status).toBe("blocker");
  });
});
