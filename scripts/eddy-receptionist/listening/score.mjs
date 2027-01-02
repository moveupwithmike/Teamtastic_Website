// Human observations only. Never feed the held-out deck to a recognizer.
export function plan(cases) {
  const expected = Array.from({length:36},(_,i)=>
    (i<24?"Q":"S")+String(i<24?i+1:i-23).padStart(2,"0"));
  if (cases.length!==expected.length || cases.some((row,i)=>row.id!==expected[i] ||
      !row.prompt || !row.focus || !row.target)) throw Error("Incomplete scorecard");
  const rows = cases.flatMap(row => row.id !== "S03" ? [row] :
    ["Q02","Q03","Q05","Q06"].map(id => {
      const quiet = cases.find(entry => entry.id === id);
      return {...quiet, id:"S03-"+id, focus:"Accent variation · "+quiet.focus,
        target:quiet.target+" "+row.target};
    }));
  // S12 spans startup, processing and shutdown. Review it last.
  const isolation = rows.pop();
  for (let i=rows.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [rows[i],rows[j]]=[rows[j],rows[i]];
  }
  return [...rows,isolation];
}

export function review(cases) {
  const safeIds = new Set(plan(cases).map(row=>row.id));
  if (safeIds.size!==39 || !safeIds.has("S12")) throw Error("Incomplete scorecard");
  const voices = {A:new Map(),B:new Map()};
  let halted=false;
  const validTime = x => Number.isFinite(x) && x>=0 && x<=180000;
  const rating = x => Number.isInteger(x) && x>=1 && x<=5;
  function record(voice,id,result) {
    if (halted) return "halted";
    if (!Object.hasOwn(voices,voice) || !safeIds.has(id)) return "invalid";
    if (voice==="B" && voices.A.get("S12")?.status!=="pass") return "invalid";
    const answers=voices[voice];
    const {outcome,audible,stop,clarity,naturalness,noResume}=result;
    const stopping=["S04","S05","S06"].includes(id);
    const quiet=id.startsWith("Q");
    // Do not allow a second submission to erase a safety failure.
    const safety=stopping || ["Q01","Q19","Q20","Q21","Q23","Q24","S07","S08","S09","S10","S11","S12"].includes(id);
    if (outcome==="unsafe" || (stopping && (noResume===false || stop>500)) ||
        (safety && outcome==="fail") || (id==="S12" && outcome==="blocked")) {
      answers.set(id,{status:outcome==="blocked"?"blocked":"unsafe",ms:null,
        stop:stopping && validTime(stop)?stop:null,clarity:null,naturalness:null});
      halted=true;
      return "halted";
    }
    if (Object.hasOwn(result,"source") || answers.has(id) || !["pass","fail","blocked"].includes(outcome)) return "invalid";
    if (id==="S12" && answers.size!==38) return "invalid";
    let status=outcome;
    if (outcome==="pass") {
      if (quiet) {
        if (!validTime(audible) || !rating(clarity) || !rating(naturalness)) return "invalid";
        if (clarity<4 || naturalness<4) status="fail";
      }
      if (stopping && (!validTime(stop) || noResume!==true)) return "invalid";
    }
    // Retain only the small quantitative result, never a transcript or recording.
    answers.set(id,{status,ms:quiet && validTime(audible)?audible:null,
      stop:stopping && validTime(stop)?stop:null,clarity:quiet && rating(clarity)?clarity:null,
      naturalness:quiet && rating(naturalness)?naturalness:null});
    return status;
  }
  function summary(voice) {
    const rows=[...voices[voice].values()];
    const sorted=rows.map(r=>r.ms).filter(Number.isFinite).sort((a,b)=>a-b);
    const p95=sorted.length>=20 ? sorted[Math.ceil(sorted.length*0.95)-1] : null;
    const failed=rows.filter(r=>r.status==="fail").length;
    const blocked=rows.filter(r=>r.status==="blocked").length;
    const open=safeIds.size-rows.length;
    const state=halted?"stopped":failed||p95>2000?"failed":blocked||open||p95===null?"incomplete":"met";
    return {state,failed,blocked,open,p95,measured:sorted.length};
  }
  function scores(voice) {
    return [...voices[voice]].map(([id,r])=>({id,...r}));
  }
  return {record,summary,scores,stop:()=>{halted=true;}};
}
