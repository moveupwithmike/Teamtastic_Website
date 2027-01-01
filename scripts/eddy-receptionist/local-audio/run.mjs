import { spawnSync } from "node:child_process";
import { resample } from "./acoustics.mjs";
import { rehearse } from "./rehearsal.mjs";

function worker(mode,input="") {
  const result=spawnSync(process.argv[2],[mode],{
    input,timeout:10000,maxBuffer:4000000,env:{},killSignal:"SIGKILL"
  });
  if (result.status!==0 || result.error || result.signal) {
    result.stdout?.fill(0);
    throw Error("Isolated "+mode+" unavailable. Return to silent practice. Status "+result.status);
  }
  return result.stdout;
}

function render(mode,text) {
  const buffer=worker(mode,text);
  try { return resample(buffer); }
  finally { buffer.fill(0); }
}

worker("probe");
console.log("S01 · loopback bind and source write access denied");
let count=0;
const timings=[];
rehearse(render,(id,ms,ready)=>{
  console.log(id,"matched · reply length",ms,"ms · buffer ready",ready,"ms");
  timings.push(ready);
  count++;
},id=>console.log(id,"· in-memory safety check passed"));
console.log("p95 from complete input to complete reply buffer (ms)",timings.sort((a,b)=>a-b)[Math.ceil(.95*count)-1]);
console.log(count,"fictional turns matched. Stop, privacy, fifteen and five unknown phrases checked.");
console.log("No playback. Audible latency and physical stop timing are unmeasured.");
