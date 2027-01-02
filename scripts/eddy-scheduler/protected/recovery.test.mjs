// Extract only the reviewed routine body, with no installation or live connection.
// Run it against three synthetic tables. Roll back every exercise in private memory.
import {readFileSync} from "node:fs";
import {test,after} from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";

const source=readFileSync(new URL("../../../supabase/migrations/20270101195000_eddy_safe_recovery.sql",import.meta.url),"utf8");
const parts=source.split("$recovery$");
assert.equal(parts.length,3);
const logic=parts[1];
assert.doesNotMatch(logic,/\b(?:execute|grant|drop|commit|create|truncate|delete|alter)\b|\b(?:net|cron|auth|vault)\./i);
const db=new PGlite();
after(()=>db.close());
const prior={master_enabled:false,gmail_ingestion_enabled:false,daily_report_enabled:false,
  proposal_email_enabled:false,prospecting_enabled:false,sequence_followups_enabled:false,
  outbound_auto_paused:true,daily_prospecting_cap:1};
async function trial(action,changes={},phase="inbound_pilot",history=true,paused=true){
  await db.exec("begin");
  try{
    await db.exec(`
      create table public.system_config(id boolean,master_enabled boolean,gmail_ingestion_enabled boolean,
        daily_report_enabled boolean,proposal_email_enabled boolean,prospecting_enabled boolean,
        sequence_followups_enabled boolean,outbound_auto_paused boolean,daily_prospecting_cap int,
        updated_by text,updated_at timestamptz,unrelated text);
      create table public.b2b_launch_state(id boolean,phase text,prior_config jsonb,launched_at timestamptz,
        launched_by text,paused_at timestamptz,paused_by text,pause_reason text,updated_at timestamptz,updated_by text);
      create table public.b2b_launch_history(action text,from_phase text,to_phase text,actor text,reason text,
        before_config jsonb,after_config jsonb,created_at timestamptz default now());
      create function public.simulate(p_action text,p_actor text,p_reason text) returns jsonb language plpgsql
        security invoker set search_path='' as $lab$${logic}$lab$;
    `);
    const saved=JSON.stringify({...prior,...changes});
    await db.query("insert into public.system_config values(true,$1,true,true,true,true,true,true,5,null,null,'retain')",[!paused]);
    await db.query("insert into public.b2b_launch_state values(true,$1,$2,now(),'owner')",[phase,saved]);
    if(history) await db.query("insert into public.b2b_launch_history values('begin_pilot','off','inbound_pilot','owner',null,$1)",[saved]);
    const query=async sql=>(await db.query(sql)).rows[0];
    const {result}=await db.query("select public.simulate($1,'owner','exercise') as result",[action]).then(r=>r.rows[0]);
    const flags=await query("select * from public.system_config");
    assert.equal(flags.gmail_ingestion_enabled,true);
    assert.equal(flags.daily_report_enabled,true);
    assert.equal(flags.daily_prospecting_cap,5);
    assert.equal(flags.unrelated,"retain");
    assert.equal(flags.outbound_auto_paused,true);
    const {events}=await query("select count(*)::int events from public.b2b_launch_history where action<>'begin_pilot'");
    assert.equal(events,Number(result.changed));
    if(result.changed){
      for(const key of ["master_enabled","proposal_email_enabled","prospecting_enabled","sequence_followups_enabled"])
        assert.equal(flags[key],false,key);
      assert.equal((await query("select phase from public.b2b_launch_state")).phase,result.phase);
    } else {
      assert.equal(flags.prospecting_enabled,true);
      assert.equal((await query("select phase from public.b2b_launch_state")).phase,phase);
    }
    return result;
  }finally{await db.exec("rollback");}
}

test("pause shuts off simulated sends despite phase drift and no readiness reader",async()=>{
  for(const phase of ["off","inbound_pilot","paused","rolled_back","controlled_scale"]){
    assert.equal((await trial("pause",{},phase,false,false)).phase,"paused");
  }
});
test("rollback requires authentic history, preserves safety flags and cannot resume",async()=>{
  assert.equal((await trial("rollback")).phase,"rolled_back");
  for(const change of [{master_enabled:true},{proposal_email_enabled:true},{prospecting_enabled:"false"},
    {outbound_auto_paused:false},{sequence_followups_enabled:true},{daily_prospecting_cap:501}]){
    assert.equal((await trial("rollback",change)).changed,false);
  }
  assert.equal((await trial("rollback",{},"paused",false)).changed,false);
  assert.equal((await trial("resume")).changed,false);
});
