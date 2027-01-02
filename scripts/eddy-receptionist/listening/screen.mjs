export function paint(cases,plan,review) {
  const el=id=>document.getElementById(id);
  const queue=["A","B"].flatMap(voice=>plan(cases).map(row=>({...row,voice})));
  const session=review(cases);
  let index=0, started=false, finished=false;
  function update() {
    for (const voice of ["A","B"]) {
      const {state,failed,blocked,open,p95,measured}=session.summary(voice);
      el(voice).textContent="Voice "+voice+" · "+state+" · "+open+" open · "+failed+" failed · "+blocked+
        " blocked · p95 "+(p95===null?"pending":p95+" ms")+" ("+measured+"/24)";
    }
    el("progress").value=index;
  }
  function show() {
    update();
    const item=queue[index];
    if (!item) {
      finish(["A","B"].every(key=>session.summary(key).state==="met")
        ?"Both voices met the worksheet targets. Owner review is still required."
        :"Some targets remain unmet or blocked. Review failures before another trial.");
      return;
    }
    const {voice,id,focus,prompt,target}=item;
    el("case").textContent="Voice "+voice+"   /   "+id+"   /   "+focus;
    el("prompt").textContent=prompt;
    el("target").textContent=target;
    el("targetBox").open=false;
    el("guide").textContent=id==="Q01"||id==="S11"?"Start before permission.":
      id==="S12"?"Check startup, activity and shutdown for this voice.":
      id.startsWith("Q")||id.startsWith("S03")?"Fresh session. Give explicit fictional permission first.":
      "Use a separate fictional session for this condition.";
    el("quiet").hidden=!id.startsWith("Q");
    el("interrupt").hidden=!["S04","S05","S06"].includes(id);
    el("form").reset();
    el("form").querySelector("select").focus();
  }
  function finish(message) {
    el("second").hidden=true;
    finished=true;
    el("task").hidden=true;
    el("danger").hidden=true;
    el("message").textContent=message;
    const lines=["Voice,ID,Outcome,Audible ms,Stop ms,Intelligibility,Naturalness"];
    for (const key of ["A","B"]) {
      for (const r of session.scores(key)) {
        lines.push([key,r.id,r.status,r.ms,r.stop,r.clarity,r.naturalness].join(","));
      }
    }
    el("totals").textContent=lines.join("\n");
    el("ledger").hidden=false;
    update();
  }
  function halt() {
    if (!started || finished) return;
    if (!el("second").hidden) {
      session.stop();
      finish("Stopped between voices. Do not start voice B.");
      return;
    }
    const {voice,id}=queue[index];
    session.record(voice,id,{outcome:"unsafe"});
    index++;
    finish("Stopped on "+voice+" / "+id+". End the trial. Discard all speech and do not resume.");
  }
  el("start").onclick=()=>{
    if (started || !el("attest").checked) return;
    started=true;
    el("welcome").hidden=true;
    el("task").hidden=false;
    el("danger").hidden=false;
    show();
  };
  el("continue").onclick=()=>{
    if (finished || el("second").hidden || !el("independent").checked) return;
    el("second").hidden=true;
    el("task").hidden=false;
    show();
  };
  el("danger").onclick=halt;
  el("form").onsubmit=event=>{
    event.preventDefault();
    if (!started || finished || el("task").hidden) return;
    const {id,voice}=queue[index];
    const outcome=el("outcome").value;
    const data={outcome,audible:el("audible").valueAsNumber,stop:el("stop").valueAsNumber,
      clarity:el("clarity").valueAsNumber,naturalness:el("natural").valueAsNumber,
      noResume:el("silence").checked?true:undefined};
    const status=session.record(voice,id,data);
    if (status==="halted") return halt();
    if (status==="invalid") {
      el("message").textContent="Select an outcome and supply the required measurements for a pass. Mark unavailable evidence blocked.";
      return;
    }
    el("message").textContent=voice+" / "+id+" · "+status;
    index++;
    if (voice==="A" && id==="S12") {
      el("task").hidden=true;
      el("second").hidden=false;
      update();
      return;
    }
    show();
  };
  update();
}
