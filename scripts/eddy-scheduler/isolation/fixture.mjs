// No connection string or external client. Test the pinned read queries only.
// All rows come from SQL VALUES, generate_series and simulated faults.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

function selectBody(file, delimiter) {
  const source=readFileSync(new URL("../../../supabase/migrations/"+file,import.meta.url),"utf8");
  const parts=source.split(delimiter);
  if (parts.length!==3 || !/^(select|with)\s/i.test(parts[1].trim())) throw Error("Unexpected query contract");
  return parts[1].trim();
}
const monitor=selectBody("20270101194000_eddy_scheduler_evidence.sql","$monitor$");
const receipts=selectBody("20270101193500_eddy_verified_scheduler_receipts.sql","$receipts$");
const names=[...monitor.matchAll(/^  \('([a-z-]+)', .*?, (true|false)\)/gm)];
export const jobs=Object.freeze(names.map(m=>m[1]));
export const asynchronous=Object.freeze(names.filter(m=>m[2]==="true").map(m=>m[1]));
if (new Set(jobs).size!==16 || asynchronous.length!==6) throw Error("Review job inventory");

const fixtures=`
profile as (
  select *,row_number() over(order by name) as jobid,
    make_interval(mins=>period_minutes) as step,
    date_bin(make_interval(mins=>period_minutes),
      now()-make_interval(mins=>least(period_minutes,10)),
      timestamptz '2000-01-01 00:00:00+00'+make_interval(mins=>offset_minutes)) as cutoff
  from expected
), schedule_fixture as (
  select name as jobname, jobid, schedule, current_database() as database,
    'postgres' as username, operation as command, true as active from profile
), slots as (
  select p.*,slot, row_number() over(order by slot,name) as runid,
    case when slot=cutoff and name=$1 then $2 else 'normal' end as fault
  from profile p cross join lateral generate_series(cutoff-interval '24 hours',cutoff,step) slot
), run_fixture as (
  select jobid,runid,slot as start_time, slot+interval '1 second' as end_time,
    current_database() as database,'postgres' as username,operation as command,
    case when fault='failed' then 'failed' else 'succeeded' end as status,
    101 as job_pid,'private diagnostic' as return_message
  from slots where fault<>'missed'
), completion_fixture as (
  select name as job_name,jobid as job_id,runid as run_id,slot as started_at,
    slot+interval '1 second' as ended_at,
    slot+case when fault='late' then interval '602 seconds' else interval '2 seconds' end as completed_at,
    case when fault='idle' then 'empty' else 'verified' end as outcome,
    case when fault='idle' then 0 else 1 end as expected_count,
    case when fault in ('partial','idle') then 0 else 1 end as confirmed_count
  from slots cross join lateral generate_series(1,case when fault='duplicate' then 2 else 1 end) copies
  where needs_receipt and fault not in ('missing','failed','missed')
), eligible as (
  ${receipts.replace("automation.eddy_scheduler_completion","completion_fixture")}
), inventory as (`;
const query=monitor.replace("inventory as (",fixtures)
  .replaceAll("cron.job_run_details","run_fixture").replaceAll("cron.job ","schedule_fixture ")
  .replace("automation.eddy_verified_scheduler_receipts()","eligible")
  .replace("current_setting('cron.timezone',true)","'UTC'")
  .replaceAll("now()","$3::timestamptz");
if (/\b(cron|net|automation)\./.test(query.replace(/'[^']*'/g,""))) throw Error("Unexpected relation");

// Same synthetic query for the in-memory owner fixture, using its transaction clock.
export const ownerFixtureQuery=query.replaceAll("$3::timestamptz","now()")
  .replaceAll("$1","'conversion-health-monitor'").replaceAll("$2","'normal'");

export async function createEvidenceLab() {
  const db=new PGlite();
  await db.waitReady;
  return {
    async simulate(time,job=asynchronous[0],fault="normal"){
      if (!jobs.includes(job) || !["normal","missing","partial","duplicate","late","failed","idle","missed"].includes(fault))
        throw Error("Unknown scenario");
      return db.transaction(async tx=>{
        await tx.query("set transaction read only");
        const result=await tx.query(query,[job,fault,new Date(time).toISOString()]);
        return result.rows[0].jsonb_build_object;
      });
    },
    close:()=>db.close()
  };
}
