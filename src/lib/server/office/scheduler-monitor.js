import "server-only";

// Match the fixed SQL inventory. Never serialize unknown names or RPC errors.
const labels = new Map([
  ["holiday-sla-escalation","Holiday escalations"],
  ["production-incident-monitor","Incident monitor"],
  ["holiday-sla-maintenance","Holiday maintenance"],
  ["conversion-health-monitor","Conversion health"],
  ["prepare-daily-growth-brief","Daily growth brief"],
  ["prepare-growth-experiment-queue","Growth experiment queue"],
  ["prepare-daily-growth-agenda","Daily growth agenda"],
  ["gmail-reply-ingestion","Gmail replies"],
  ["teamtastic-daily-report","Daily report"],
  ["client-action-retention","Game telemetry cleanup"],
  ["warm-relationship-reactivation","Warm relationship review"],
  ["final-production-certification-monitor","Final certification monitor"],
  ["launch-readiness-watchlist","Launch watchlist"],
  ["process-event-lifecycle-jobs","Event lifecycle"],
  ["retry-pending-lead-notifications","Lead notifications"],
  ["sync-marketing-performance","Marketing reporting"],
]);

const states = new Map([
  ["current","On schedule"], ["recovered","Later run succeeded"],
  ["missing","Schedule missing"], ["disabled","Schedule disabled"],
  ["changed","Configuration changed"], ["uncertain","Incomplete run evidence"],
  ["stale","Run overdue"], ["awaiting","Awaiting next run"],
  ["duplicate","Multiple starts in one slot"], ["late","Started outside the allowed window"],
  ["unverified","Worker completion unverified"],
]);

function check(value) {
  if (!value) throw new Error("Invalid scheduler evidence");
}

function timestamp(value) {
  check(typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(value));
  const ms = Date.parse(value);
  check(Number.isFinite(ms) && new Date(ms).toISOString().slice(0,19)===value.slice(0,19));
  return ms;
}

function fields(value, expected) {
  check(value && typeof value==="object" && !Array.isArray(value) &&
    Object.keys(value).length===expected.length && expected.every(key=>Object.hasOwn(value,key)));
}

// Call only with the authenticated Office server client. This never retries jobs.
export async function loadSchedulerMonitor(db) {
  try {
    const {data,error} = await db.rpc("get_eddy_protected_scheduler_monitor", {}, {get:true});
    fields(data,["version","asOf","rows","complete24h","blocked","failed24h"]);
    check(!error && data.version===1 && Array.isArray(data.rows) && data.rows.length===labels.size);
    const asOf=timestamp(data.asOf);
    const age=Date.now()-asOf;
    check(age>=0 && age<60000 && data.complete24h===true);
    const seen=new Set();
    let failed=0, unresolved=0;
    const rows=data.rows.map(row=>{
      fields(row,["name","state","startup","execution","unknown","failedAt","succeededAt"]);
      const {name,state,startup,execution,unknown,failedAt,succeededAt}=row;
      check(labels.has(name) && !seen.has(name) && states.has(state));
      seen.add(name);
      for (const n of [startup,execution,unknown]) check(Number.isSafeInteger(n) && n>=0);
      const failures=startup+execution+unknown;
      check((failedAt!==null)===(failures>0));
      const lastFailure=failedAt===null ? null : timestamp(failedAt);
      const lastSuccess=succeededAt===null ? null : timestamp(succeededAt);
      if (lastFailure!==null) check(lastFailure<=asOf && asOf-lastFailure<=86400000);
      if (lastSuccess!==null) check(lastSuccess<=asOf);
      if (state==="current") check(failures===0 && lastSuccess!==null);
      if (state==="recovered") check(lastFailure!==null && lastSuccess!==null && lastSuccess>lastFailure);
      if (state==="awaiting") check(lastFailure!==null);
      const blocked=state!=="current" && state!=="recovered";
      if (blocked) unresolved++;
      failed+=failures;
      return {label:labels.get(name),state:states.get(state),blocked,startup,execution,unknown,lastFailure,lastSuccess};
    });
    check(data.failed24h===failed && failed<=150000 && data.blocked===(unresolved>0));
    const status=data.blocked?"blocker":failed?"warning":"pass";
    return {
      status,asOf,rows:rows.sort((a,b)=>Number(b.blocked)-Number(a.blocked)),
      detail:`${unresolved} of ${rows.length} schedules need review. ${failed} failed runs in the last 24 hours.`,
    };
  } catch {
    return {status:"blocker",detail:"Protected scheduler report unavailable or out of date. Verify it before launch.",rows:[],asOf:null};
  }
}
