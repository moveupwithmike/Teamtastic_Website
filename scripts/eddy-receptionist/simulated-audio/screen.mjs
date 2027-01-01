export function mount(document,createCall,faqs,normalizeSpeech,makeLab,casesFor,scenarios,replay) {
  const lab=makeLab(createCall,faqs,normalizeSpeech);
  const cases=casesFor(scenarios);
  const get=id=>document.getElementById(id);
  function node(tag,text="") {
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  }
  const select=get("case"), slider=get("position");
  const groups=[node("optgroup"),node("optgroup")];
  groups[0].label="Voice behavior";groups[1].label="Original dialogue";
  let passed=0;
  for (const c of cases) {
    const row=node("option",c.id+" · "+c.name);
    row.value=c.id;
    groups[c.id.startsWith("V")?0:1].append(row);
    if (!replay(lab,c).failed.length) passed++;
    else row.textContent+=" · Needs review";
  }
  select.append(...groups);
  select.value="V04";
  get("total").textContent=passed+" / "+cases.length+" simulated cases passed";
  if (passed!==cases.length) get("total").className="fail";
  let timer=null,index=0,frames=[],failed=[],fixture;
  function pause() {
    clearInterval(timer);timer=null;
    get("run").textContent=index===frames.length-1?"Replay":"Run";
  }
  function draw() {
    const frame=frames[index];
    const finished=index===frames.length-1;
    slider.value=String(index);
    get("event").textContent=frame ? frame.label.replaceAll(/[-_]/g," ") : "Session cleared";
    get("clock").textContent=frame ? (frame.now/1000).toFixed(2)+" s" : "—";
    get("step").textContent=frame ? "Event "+(index+1)+" of "+frames.length : "Press Restart to practice again";
    get("phase").textContent=frame ? "Playback · "+frame.playback : "";
    get("timeline").replaceChildren(...frames.map((f,i)=>{
      const mark=node("i");
      mark.className=f.label+(i<index?" past":i===index?" active":"");
      return mark;
    }));
    const active=Boolean(frame && !frame.ended);
    let caption="";
    if (active) {
      for (let i=index;i>=0 && frames[i].session===frame.session;i--) {
        if (frames[i].caption) {caption=frames[i].caption;break;}
      }
    }
    get("caption").textContent=!active?"No caller details retained.":
      frame.pending?"Waiting for a final result. Partial words are ignored.":caption || "No caller details yet.";
    get("reply").textContent=frame?.reply || "The rehearsal is stopped.";
    get("action").textContent=frame?.result || "Cleared";
    get("permission").textContent=!active?"Cleared":frame.permission?"Opted in":"Awaiting choice";
    get("facts").replaceChildren();
    for (const [key,label] of Object.entries({occasion:"Occasion",guests:"Guests",date:"Date",time:"Local time",zone:"Time zone"})) {
      const entry=node("div");
      entry.append(node("dt",label),node("dd",frame?.facts[key] || "—"));
      get("facts").append(entry);
    }
    get("outcome").textContent=!frame?"Session data cleared.":finished ?
      (failed.length?"Review this scenario. ":"Expected result matched. ")+fixture.goal :
      "In progress · "+frame.state.replaceAll("_"," ");
    get("counters").replaceChildren();
    for (const [key,label] of [["partials","Partials"],["interrupts","Cancellations"],["ignored","Ignored"]]) {
      const el=node("div");
      el.append(node("strong",String(frame?.counts[key] || 0)),label);
      get("counters").append(el);
    }
    get("next").disabled=get("finish").disabled=finished || !frame;
    get("stop").disabled=get("run").disabled=slider.disabled=!frame;
    if (timer===null) get("run").textContent=finished?"Replay":"Run";
  }
  function reset() {
    pause();
    fixture=cases.find(c=>c.id===select.value);
    ({frames,failed}=replay(lab,fixture));
    get("goal").textContent=fixture.goal;
    slider.max=String(frames.length-1);
    index=0;draw();
  }
  function clear() {
    pause();index=0;frames=[];failed=[];
    get("goal").textContent="All simulated playback and pending events have stopped.";
    draw();
  }
  function jump(i) {
    if (!frames.length) return;
    pause();index=Math.min(i,frames.length-1);draw();
  }
  select.addEventListener("change",reset);
  slider.addEventListener("input",()=>jump(Number(slider.value)));
  get("reset").addEventListener("click",reset);
  get("next").addEventListener("click",()=>jump(index+1));
  get("finish").addEventListener("click",()=>jump(frames.length-1));
  get("stop").addEventListener("click",clear);
  get("run").addEventListener("click",()=>{
    if (timer!==null) {pause();return;}
    if (index===frames.length-1) reset();
    get("run").textContent="Pause";
    timer=setInterval(()=>{
      if (!frames.length) return;
      index++;
      if (index>=frames.length-1) pause();
      draw();
    },700);
  });
  document.addEventListener("visibilitychange",()=>{if (document.hidden) clear();});
  document.defaultView.addEventListener("pagehide",clear);
  reset();
}
