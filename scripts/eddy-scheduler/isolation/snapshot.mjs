// Local capability model. A real owner job must derive these observations
// from trusted database metadata. No privilege can be supplied via Office.
const roles=["anon","authenticated","service_role"];
const states=new Set(["current","recovered","missing","disabled","changed","uncertain",
  "stale","awaiting","duplicate","late","unverified"]);
const minute=60000, day=1440*minute;
const keys=(o,fields)=>o!==null && typeof o==="object" && !Array.isArray(o)
  && Object.keys(o).length===fields.length && fields.every(f=>Object.hasOwn(o,f));

export function permitsIsolation(p){
  // Removing schema USAGE alone is insufficient. Require independent verification
  // that no indirect paths, including views, role switches or existing sessions,
  // can access raw evidence. This is a proposed policy, never a live override.
  if (!p || p.ownerDispatch!==true || p.ownerRead!==true || p.workersReady!==true
    || p.utc!==true || p.callersReviewed!==true || p.indirectAccessDenied!==true
    || p.managedHistoryProtected!==true || p.sessionReviewComplete!==true
    || !keys(p.roles,roles)) return false;
  return roles.every(name=>{
    const r=p.roles[name];
    return r?.cronUsage===false && r.netUsage===false && r.transportRead===false
      && r.transportWrite===false && r.sequenceReset===false && r.canEditHistory===false
      && r.canPublish===false && r.canModifyReceipts===false
      && r.canReadSummary===(name==="service_role");
  });
}

function validate(raw,jobs,now,since){
  const time=value=>{
    if (typeof value!=="string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(value))
      throw Error("Invalid time");
    const ms=Date.parse(value);
    if(!Number.isFinite(ms) || ms>now || ms<since ||
      new Date(ms).toISOString().slice(0,19)!==value.slice(0,19)) throw Error("Time outside trusted window");
    return ms;
  };
  if(!keys(raw,["version","asOf","rows","blocked","complete24h","failed24h"]) ||
     raw.version!==1 || time(raw.asOf)!==now || raw.complete24h!==true ||
     !Array.isArray(raw.rows) || raw.rows.length!==16) throw Error("Invalid snapshot");
  const missing=new Set(jobs);
  let total=0,blocked=!raw.complete24h;
  const rows=raw.rows.map(row=>{
    if(!keys(row,["name","state","startup","execution","unknown","failedAt","succeededAt"]))
      throw Error("Unexpected fields");
    const {name,state,startup,execution,unknown,failedAt,succeededAt}=row;
    if(!missing.delete(name) || !states.has(state) ||
        ![startup,execution,unknown].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=150000))
      throw Error("Invalid schedule");
    const failed=startup+execution+unknown;
    const last=failedAt===null?null:time(failedAt);
    const success=succeededAt===null?null:time(succeededAt);
    if ((failed>0)!==(last!==null) || (last!==null && now-last>day)
      || (state==="current" && (failed!==0 || success===null))
      || (state==="recovered" && (last===null || success===null || success<=last))
      || (state==="awaiting" && !failed)) throw Error("Inconsistent evidence");
    blocked ||= !["current","recovered"].includes(state);
    total+=failed;
    return {name,state,startup,execution,unknown,failedAt,succeededAt};
  });
  if(missing.size || total>150000 || total!==raw.failed24h || raw.blocked!==blocked)
    throw Error("Inconsistent totals");
  return {version:1,asOf:raw.asOf,blocked,complete24h:raw.complete24h,failed24h:total,rows};
}

export function createSnapshotLab(jobs,clock){
  const inventory=[...jobs];
  if(new Set(inventory).size!==16 || inventory.length!==16) throw Error("Invalid inventory");
  let last=null,since=null,saved=null,highWater=-1;
  function quarantine(){
    since=last=saved=null;
    return false;
  }
  // Owner capability stays separate from the simulated Office reader.
  function observe(policy){
    const now=clock();
    if(!Number.isSafeInteger(now) || now<highWater) return quarantine();
    highWater=now;
    if(!permitsIsolation(policy)) return quarantine();
    if(last===null || now-last>minute){quarantine();since=now;}
    last=now;
    return now-since>=day+10*minute;
  }
  function publish(policy,raw){
    if(!observe(policy)) return false;
    try {
      if(saved && saved.at>=last) return quarantine();
      saved={at:last,data:validate(raw,inventory,last,since)};
      return true;
    } catch {return quarantine();}
  }
  const office=Object.freeze({async rpc(method,args,options){
    const now=clock();
    if(!Number.isSafeInteger(now) || now<highWater) quarantine();
    else {
      highWater=now;
      if(saved && now-saved.at>=minute) saved=null;
    }
    if(method!=="get_eddy_protected_scheduler_monitor" || !keys(args,[]) || !keys(options,["get"]) ||
       options.get!==true || !saved)
      return {data:null,error:{code:"evidence_unavailable"}};
    return {data:structuredClone(saved.data),error:null};
  }});
  return {owner:Object.freeze({observe,publish,quarantine}),office};
}
