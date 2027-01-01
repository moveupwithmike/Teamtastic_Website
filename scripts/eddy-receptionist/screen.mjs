export function mount(document,createCall,scenarios,runScenario,faqs) {
  const el=id=>document.getElementById(id);
  const node=(tag,text,style="")=>{
    const item=document.createElement(tag);
    item.className=style;
    item.textContent=text;
    return item;
  };
  const titles={
    permission:"Awaiting consent",intent:"Ready to listen",intake:"Gathering details",clarify:"Clarify details",
    review:"Ready for review",reviewed:"Recap checked",human_option:"Human help requested",private:"Privacy stop",
    faq:"Public information",unverified:"Relationship unverified",stopped:"Consent withdrawn",
    ended:"Call ended",rejected:"Rejected",fallback:"Unavailable",no_slot:"No slot confirmed",
    unconfirmed:"Check availability",preference:"Consultation preference",no_send:"Information only",
    silence:"Waiting for reply",sensitive:"Details withheld",
  };
  const labels={occasion:"Occasion",guests:"Guests",date:"Event date",time:"Event time",zone:"Event zone"};
  const select=el("scenario"),input=el("input"),log=el("log");
  for (const [i,[label]] of scenarios.entries()) {
    const option=node("option",label);
    option.value=String(i);
    select.append(option);
    if (label==="Corrected size") option.selected=true;
  }
  let call,seq,expiry;
  function suggestions(v) {
    if (v.ended) return [];
    if (!v.permission) return [["Yes, continue","Yes"],["What do you store?","What do you store?"],["Ask for a person","I want a human"]];
    const picks=[];
    if (!v.facts.occasion) picks.push(["Team game","We want a team game."]);
    if (!v.facts.guests) picks.push(["40 guests","A group of 40."]);
    if (!v.facts.date) picks.push(["Event · June 14, 2027","Event June 14, 2027"]);
    if (!v.facts.time || !v.facts.zone) picks.push(["Event · 3 PM Eastern","Event 3 PM Eastern"]);
    if (!v.planning) picks.push(["Planning call","Planning call"]);
    else if (!v.consultation.date && !v.consultation.time && !v.consultation.zone) {
      picks.push(["Call · May 4, 11 AM Pacific","Planning call May 4, 2027 at 11 AM Pacific"]);
    }
    if (v.state==="review") picks.push(["That’s right","Yes"]);
    else if (v.summary) picks.push(["Read back","Please read it back."]);
    else picks.push(["Ask an FAQ","Do guests have to install anything?"]);
    return picks;
  }
  function render(v,result="") {
    el("result").textContent=result;
    el("state").textContent=titles[v.state];
    el("guidance").textContent=v.next;
    log.replaceChildren();
    for (const {speaker,text} of v.dialogue) {
      const bubble=node("div","","msg"+(speaker==="Caller"?" caller":""));
      bubble.append(node("b",speaker),node("div",text));
      log.append(bubble);
    }
    log.scrollTop=log.scrollHeight;
    el("facts").replaceChildren();
    for (const [key,label] of Object.entries(labels)) {
      const row=node("div",""),value=v.facts[key];
      row.append(node("dt",label),node("dd",value || "—",value?"":"empty"));
      el("facts").append(row);
    }
    if (v.planning) {
      for (const [key,label] of Object.entries({date:"Call date",time:"Call time",zone:"Call zone"})) {
        const row=node("div",""),value=v.consultation[key];
        row.append(node("dt",label),node("dd",value || "—",value?"":"empty"));
        el("facts").append(row);
      }
    }
    el("missing").textContent=v.ended ? "Start a new practice call." : !v.permission ?
      "Would you like to continue with AI?" : v.state==="reviewed" ? "Is there anything else to clarify?" :
      v.state==="clarify" ? v.dialogue.at(-1).text :
      v.planning && v.focus==="consultation" && v.state==="preference" ? "Is the preferred call date, time and zone correct?" :
      !v.missing.length ? "Are these details correct?" :
      "Could you confirm the "+v.missing[0]+"?";
    el("draft").hidden=!v.draft;
    el("draft").querySelector("p").textContent=v.draft;
    el("choices").replaceChildren();
    for (const [label,line] of suggestions(v)) {
      const chip=node("button",label);
      chip.type="button";
      const owner=call;
      chip.addEventListener("click",()=>{
        if (owner===call && chip.isConnected) submit(line);
      });
      el("choices").append(chip);
    }
    input.value="";
    input.disabled=el("reply").disabled=el("end").disabled=v.ended;
    el("prompt").textContent=v.ended ? "Session cleared. Choose New call to try again." :
      "Only the latest response and structured details appear. Hiding the tab or three minutes of inactivity clears the call.";
    document.defaultView.clearTimeout(expiry);
    const owner=call;
    if (!v.ended && v.permission) expiry=document.defaultView.setTimeout(()=>{
      if (owner===call) end();
    },180000);
  }
  function submit(text) {
    if (input.disabled) return;
    render(call.turn({id:++seq,type:"line",text}));
    if (!input.disabled) input.focus();
  }
  function end() {
    render(call.turn({type:"hangup",id:++seq}));
  }
  function start() {
    if (call) call.turn({type:"hangup",id:++seq});
    seq=0;
    call=createCall(faqs);
    render(call.view());
  }
  document.querySelector("form").addEventListener("submit",event=>{
    event.preventDefault();
    if (input.value.trim() && !input.disabled) submit(input.value);
  });
  el("clear").addEventListener("click",start);
  el("end").addEventListener("click",end);
  document.addEventListener("visibilitychange",()=>{if (document.hidden) end();});
  el("run").addEventListener("click",()=>{
    const [,expected,steps]=scenarios[Number(select.value)];
    start();
    const result=runScenario(call,steps);
    seq=steps.length;
    render(result,result.state===expected?"Expected result matched":"Review this result");
  });
  select.addEventListener("change",()=>{el("result").textContent="";});
  document.defaultView.addEventListener("pagehide",start);
  start();
}
