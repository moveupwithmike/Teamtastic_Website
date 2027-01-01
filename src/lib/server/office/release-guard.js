import "server-only";

const reasons = {
  missing_run: "Start a monitored certification after preflight.",
  observation: "Verify a continuous, healthy 24-hour observation window.",
  core_jobs: "This run contains unresolved core scheduler failures. Review the run before starting a new one.",
  stripe: "Stripe verification evidence is missing.",
  preflight: "One or more required preflight checks lack evidence.",
  b2b: "The latest B2B test must pass.",
  stale_snapshot: "A current watchlist snapshot is required.",
  watchlist: "Review the blockers in the operational snapshot.",
  mailbox: "The monitored mailbox needs a recent healthy sync.",
  incidents: "Resolve outstanding high or critical incidents.",
  tasks: "Review overdue high-priority sales tasks.",
  deals: "Review overdue or missing deal actions.",
  scheduler: "Verify 24 hours of scheduler history without failures.",
};
const unavailable = { available:false, canSign:false, canActivate:false, run:null,
  issues:["Release evidence is unavailable or stale. Keep activation on hold."] };

export function releaseDecision(data, now=Date.now()) {
  const age=now-Date.parse(data?.asOf);
  if (data?.version!==1 || typeof data.asOf!=="string" || !Number.isFinite(age) ||
      age < -5000 || age>60000 || !["running","ready_for_signoff","passed","failed"].includes(data.state) ||
      typeof data.run!=="string" || !data.run.trim() || typeof data.signed!=="boolean" ||
      typeof data.watchClear!=="boolean" || !Array.isArray(data.problems) ||
      data.problems.some(k=>typeof k!=="string" || !Object.hasOwn(reasons,k))) return unavailable;
  const issues=data.problems.map(key=>reasons[key]);
  for (const [field,key] of [["incidents","incidents"],["overdue","tasks"],["deals","deals"]]) {
    if (!Number.isSafeInteger(data[field]) || data[field]<0 || (data[field]>0)!==data.problems.includes(key)) {
      return unavailable;
    }
  }
  const canSign=issues.length===0 && data.state==="ready_for_signoff" && !data.signed;
  if (!data.signed || data.state!=="passed") issues.push("Named final sign-off is outstanding.");
  if (!data.watchClear && !data.problems.includes("watchlist")) issues.push("The operational watchlist has not cleared.");
  return {available:true,run:data.run,canSign,canActivate:issues.length===0,issues,
    overdue:data.overdue,incidents:data.incidents};
}

export async function loadReleaseGuard(db) {
  try {
    const {data,error}=await db.rpc("get_eddy_release_guard",{},{get:true});
    return error ? unavailable : releaseDecision(data);
  } catch { return unavailable; }
}

// The assistant must not convert a limited operational snapshot into release permission.
export async function guardedReadiness(db, snapshot) {
  if (snapshot?.error || !snapshot?.data || snapshot.data.status==="blocked") return snapshot;
  const guard=await loadReleaseGuard(db);
  if (guard.canActivate) return snapshot;
  return {data:{status:"blocked",created_at:snapshot.data.created_at,
    blocker_count:guard.issues.length,warning_count:snapshot.data.warning_count,
    checks:guard.issues.map(detail=>({key:"release_safeguards",blocking:true,detail}))},error:null};
}
