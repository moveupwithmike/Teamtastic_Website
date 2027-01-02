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
    const db={rpc:vi.fn().mockResolvedValue({data})};
    const monitor=await loadSchedulerMonitor(db);
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith("get_eddy_protected_scheduler_monitor",{},{get:true});
    expect(monitor.status).toBe("pass");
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
    data.rows[8].state="unverified";
    const html=renderToStaticMarkup(<SchedulerMonitor monitor={await read(data)}/>);
    expect(html).toContain("Worker completion unverified");
    expect(html).not.toMatch(/private operation|1782001|<button|<form/);
    data.blocked=false;
    expect((await read(data)).status).toBe("blocker");
  });
  it("blocks unexpected fields, partial reports and invalid UTC dates without rendering raw data",async()=>{
    for(const corrupt of [
      d=>{d.command="hidden";},
      d=>Object.assign(d.rows[8],{operation:"private operation",run_id:1782001,return_message:"sensitive"}),
      d=>{d.rows[2].succeededAt="2026-02-30T10:00:00Z";},
      d=>{d.rows[3].succeededAt="2026-02-01T10:00:00+01:00";},
      d=>{d.complete24h=false;d.blocked=true;},
    ]){
      const data=fixture();
      corrupt(data);
      const monitor=await read(data);
      expect(monitor).toMatchObject({status:"blocker",rows:[],asOf:null});
      expect(renderToStaticMarkup(<SchedulerMonitor monitor={monitor}/>)).not.toMatch(/hidden|sensitive|private operation|1782001/);
    }
  });
  it("expires at exactly one minute, rejects future reports and never falls back to the old reader",async()=>{
    const data=fixture(), at=Date.parse(data.asOf);
    const now=vi.spyOn(Date,"now");
    try {
      now.mockReturnValue(at+59999);
      expect((await read(data)).status).toBe("pass");
      for(const ms of [at+60000,at-1]){
        now.mockReturnValue(ms);
        expect((await read(data)).status).toBe("blocker");
      }
      now.mockReturnValue(at);
      for(const response of [{data:null},{data,error:{message:"private"}}]){
        const rpc=vi.fn().mockResolvedValue(response);
        expect(await loadSchedulerMonitor({rpc})).toMatchObject({status:"blocker",rows:[]});
        expect(rpc).toHaveBeenCalledExactlyOnceWith("get_eddy_protected_scheduler_monitor",{},{get:true});
      }
    } finally {now.mockRestore();}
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
