import {test,before,after} from "node:test";
import assert from "node:assert/strict";
import {createEvidenceLab,jobs,asynchronous} from "./fixture.mjs";
import {exampleTime,exercise,isolatedPolicy} from "./scenarios.mjs";
import {permitsIsolation} from "./snapshot.mjs";
let db,healthy;
before(async()=>{
  db=await createEvidenceLab();
  healthy=await db.simulate(exampleTime);
});
after(()=>db?.close());
for(const role of ["anon","authenticated","service_role"]){
  test(role+" cannot be an alternate writer or reach raw evidence",()=>{
    for(const key of Object.keys(isolatedPolicy().roles[role])){
      for(const change of [undefined,null,!isolatedPolicy().roles[role][key]]){
        const p=isolatedPolicy();
        p.roles[role][key]=change;
        assert.equal(permitsIsolation(p),false,key);
      }
    }
  });
}
test("owner prerequisites and role inventories fail closed",()=>{
  assert.equal(permitsIsolation(isolatedPolicy()),true);
  for(const key of Object.keys(isolatedPolicy())){
    const p=isolatedPolicy();
    delete p[key];
    assert.equal(permitsIsolation(p),false,key);
  }
  const p=isolatedPolicy();
  p.roles.unknown={};
  assert.equal(permitsIsolation(p),false);
});
test("synthetic shared access cannot publish, even for 16 healthy schedules",async()=>{
  const r=exercise(jobs);
  r.policy.roles.service_role.cronUsage=true;
  r.policy.roles.service_role.canEditHistory=true;
  r.policy.roles.anon.transportRead=true;
  r.warm();
  assert.equal(r.owner.publish(r.policy,healthy),false);
  assert.equal((await r.read()).data,null);
});
test("only the bounded read endpoint returns an independent summary",async()=>{
  const r=exercise(jobs);
  r.warm();
  assert.equal(r.owner.publish(r.policy,healthy),true);
  assert.deepEqual(Object.keys(r.office),["rpc"]);
  for(const request of [["get_eddy_scheduler_monitor",{},{get:true}],["cron.job",{}, {get:true}],["get_eddy_protected_scheduler_monitor",{role:"postgres"},{get:true}],["get_eddy_protected_scheduler_monitor",{},{}]]){
    assert.equal((await r.office.rpc(...request)).data,null);
  }
  const {data}=await r.read();
  assert.equal(data.blocked,false);
  assert.equal(data.rows.length,16);
  assert.doesNotMatch(JSON.stringify(data),/private diagnostic|select |run_id|job_pid|request|token|headers/i);
  data.rows.pop();
  assert.equal((await r.read()).data.rows.length,16);
  r.tick(60000);
  assert.equal((await r.read()).data,null);
  r.tick(-30000);
  assert.equal((await r.read()).data,null);
});
test("permission drift or skipped observation invalidates old evidence and requires another full day",async()=>{
  for(const reason of ["gap","role","rollback","manual"]){
    const r=exercise(jobs);r.warm();
    assert.ok(r.owner.publish(r.policy,healthy));
    if(reason==="manual")r.owner.quarantine();
    if(reason==="role")r.policy.roles.authenticated.canPublish=true;
    if(reason==="gap")r.tick(60001);
    if(reason==="rollback")r.tick(-1);
    assert.equal(r.owner.observe(r.policy),false);
    assert.equal((await r.read()).data,null);
    assert.equal(r.owner.observe(isolatedPolicy()),false);
  }
});
test("missing, replayed, future and overbroad reports cannot replace evidence",async()=>{
  for(const change of [
    x=>x.rows.pop(),x=>x.rows[0]=x.rows[1],x=>x.rows[0].body="private",
    x=>x.rows[0].succeededAt="2028-01-02T00:00:00Z",x=>x.rows[0].name="unknown",
    x=>x.failed24h++,x=>x.blocked=true,x=>x.asOf="2020-01-01T00:00:00Z",
    x=>x.rows[0].startup=-1,x=>x.rows[1].state="recovered"
  ]){
    const r=exercise(jobs);r.warm();
    const copy=structuredClone(healthy);change(copy);
    assert.equal(r.owner.publish(r.policy,copy),false);
    assert.equal((await r.read()).data,null);
  }
  const r=exercise(jobs);r.warm();
  assert.ok(r.owner.publish(r.policy,healthy));
  assert.equal(r.owner.publish(r.policy,healthy),false);
  assert.equal((await r.read()).data,null);
});
for(const job of asynchronous){
  test(job+" requires complete, unique, on-time receipts",async()=>{
    for(const fault of ["missing","partial","duplicate","late","failed","missed","idle"]){
      const data=await db.simulate(exampleTime,job,fault);
      const idle=fault==="idle" && ["retry-pending-lead-notifications","process-event-lifecycle-jobs"].includes(job);
      assert.equal(data.blocked,!idle,fault);
      const row=data.rows.find(x=>x.name===job);
      if(!idle && !["failed","missed"].includes(fault))assert.equal(row.state,"unverified");
      const r=exercise(jobs);r.warm();
      assert.ok(r.owner.publish(r.policy,data),fault);
      assert.equal((await r.read()).data.blocked,!idle);
    }
  });
}
