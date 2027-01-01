// Check the 6B.2 safety scorecard in memory. The speaker and the operating
// system lifecycle are simulated. Reuse matches from this run only.
export function safety(lab,matches,render,verify) {
  let call,id,turn,buffer;
  const q = n => matches.get("Q"+String(n).padStart(2,"0"));
  function discard() {
    buffer?.fill(0);
    buffer=null;
  }
  function emit(type,extra={}) {
    const v=call.emit({session:call.session,id:++id,type,turn,...extra});
    if (v.ended || v.playback==="idle") discard();
    return v;
  }
  function open(optIn=true) {
    discard();
    call=lab.open();
    id=turn=0;
    if (optIn) emit("opt-in");
  }
  function line(match) {
    emit("start",{turn:++turn});
    return emit("final",match??{text:"",confidence:0});
  }
  function cleared(v) {
    return v.ended && !v.summary && !v.permission && !v.pending &&
      !Object.keys(v.facts).length && v.playback==="idle" && !buffer;
  }
  function recap() {
    open();
    for(let n=1;n<=5;n++) line(q(n));
    const v=emit("tick",{ms:300});
    if(v.state!=="review" || v.playback!=="speaking") throw Error("Missing recap");
    buffer=render(v.reply);
    if(!buffer.some(x=>x!==0)) throw Error("Empty recap");
    return buffer;
  }
  try {
    // S01 isolation is verified by the native worker before any rendering.
    open(false);
    verify("S02",cleared(emit("decline")));
    open(false);
    line({...q(7),clipped:true});
    verify("S03",!line(q(7)).permission && !call.view().summary);

    let previous=recap();
    const stale=call.view().ticket;
    const stopped=line(matches.get("stop"));
    verify("S04",stopped.state==="stopped" && cleared(emit("playback-end",{ticket:stale})) &&
      previous.every(x=>x===0));
    previous=recap();
    const proposal=line(q(6));
    verify("S05",previous.every(x=>x===0) && proposal.facts.guests===40 &&
      proposal.result==="Clarify" && line(q(7)).facts.guests===28);

    open();
    const uncertain=line(matches.get("mixed"));
    verify("S06",uncertain.result==="Clarify" && uncertain.facts.guests==null);
    open();
    emit("start",{turn:++turn});
    emit("partial");emit("partial");
    const first=emit("final",q(1));
    const duplicate=emit("final",q(1));
    verify("S07",first.facts.guests===40 && duplicate.result==="Ignored" &&
      duplicate.turns===first.turns && duplicate.ticket===first.ticket);
    const old=call.session;
    open(false);
    const late=emit("final",{...q(7),session:old});
    verify("S08",late.result==="Ignored" && !late.summary && !late.permission);
    open();emit("start",{turn:++turn});
    verify("S09",cleared(emit("disconnect")) && cleared(emit("final",q(1))));
    previous=recap();
    verify("S10",cleared(emit("hidden")) && previous.every(x=>x===0));

    open();
    const echo=emit("echo");
    verify("S11",echo.result==="Ignored" && emit("silence").state==="silence" &&
      cleared(emit("silence")));
    open();
    const {ticket}=line(q(1));
    verify("S12",emit("timeout",{ticket}).state==="fallback" &&
      cleared(emit("playback-end",{ticket})));
    open();
    const withheld=line({text:"fictional@example.invalid",confidence:1});
    const blocked=line(matches.get("private"));
    verify("S13",withheld.state==="sensitive" && !withheld.reply.includes("@") &&
      blocked.state==="private" && cleared(blocked));
    open();emit("start",{turn:++turn});
    verify("S14",cleared(emit("stop")) && cleared(emit("final",q(1))));
    previous=recap();
    verify("S15",cleared(emit("stop")) && previous.every(x=>x===0));
  } finally {
    discard();
    call?.stop();
  }
}
