import {createSnapshotLab} from "./snapshot.mjs";

// A proposed isolated deployment for a test. No connection to a real role.
export function isolatedPolicy(){
  const role=canReadSummary=>({
    cronUsage:false,netUsage:false,transportRead:false,transportWrite:false,
    sequenceReset:false,canEditHistory:false,canPublish:false,canModifyReceipts:false,canReadSummary
  });
  return {
    ownerDispatch:true,ownerRead:true,workersReady:true,utc:true,callersReviewed:true,
    indirectAccessDenied:true,managedHistoryProtected:true,sessionReviewComplete:true,
    roles:{anon:role(false),authenticated:role(false),service_role:role(true)}
  };
}

export const exampleTime=Date.parse("2027-02-01T13:50:30Z");
export function exercise(jobs,finish=exampleTime){
  let now=finish-1450*60000;
  const {owner,office}=createSnapshotLab(jobs,()=>now);
  const policy=isolatedPolicy();
  const tick=ms=>{now+=ms;};
  function warm(){
    for(let i=0;i<1450;i++){owner.observe(policy); tick(60000);}
  }
  const read=()=>office.rpc("get_eddy_protected_scheduler_monitor",{},{get:true});
  return {owner,office,policy,warm,tick,read};
}
