// Each script runs through the same event boundary in the browser and Node.
export function casesFor(scenarios) {
  const action=type=>({type});
  const tick=ms=>({type:"tick",ms});
  const say=(line,confidence=0.98,clipped=false)=>({line,confidence,clipped});
  const yes=action("opt-in"),wait=tick(300),reset=action("reset");
  const size="A team game for forty guests.";
  const base=scenarios.map(([name,state,steps],index)=>{
    const events=steps.flatMap((step,i)=>{
      const item=step==="Yes" ? yes : step;
      if (step.type==="duplicate" || steps[i+1]?.type==="duplicate") return [item];
      return i===steps.length-1?[item]:[item,tick(6500)];
    });
    const checks=[["state",state]];
    if (index===16) checks.push(["facts.guests",28]);
    if (index===27) checks.push(["turns",3],["counts.ignored",1]);
    return {id:"A"+String(index+1).padStart(2,"0"),name,events,checks,
      goal:"Match the original text rehearsal outcome • "+state.replaceAll("_"," ")};
  });
  const voices=[
    ["Capture starts off","Deny permission. Start a fresh session with no retained facts.",
      [action("decline"),reset],[["permission",false],["turns",0],["summary",""]]],
    ["Uncertain permission","Clipped, uncertain and even clear spoken consent cannot opt in.",
      [say("Yes",0.99,true),say("Yes",0.48),"Yes"],[["permission",false],["turns",0],["counts.clarifications",3]]],
    ["Mid-sentence stop","Interrupt the recap and discard all details.",
      [yes,size,"Read it back",wait,"Stop",action("late-playback")],
      [["state","stopped"],["summary",""],["playback","idle"],["counts.ignored",1]]],
    ["Correction during playback","Interrupt Eddy’s recap. Change the guest count from 40 to 28 only after confirmation.",
      [yes,tick(6500),size,wait,"Actually, twenty-eight.",wait,"Yes",tick(6500),"Please read it back.",wait],
      [["facts.guests",28],["counts.clarifications",1],["counts.interrupts",2],["state","review"]]],
    ["Similar numbers","Uncertain counts must never become guest facts.",
      [yes,say("Fifteen guests",0.53),action("noise"),say("Fifty guests",0.57)],
      [["summary",""],["counts.clarifications",2],["counts.finals",0]]],
    ["Incomplete date","Ask for the missing year before reading the date back.",
      [yes,"June fourteenth.",wait,"Twenty twenty-seven.","Read it back."],
      [["facts.date","2027-06-14"],["state","review"]]],
    ["Unsupported zone","Clarify London and verify the UTC replacement.",
      [yes,"Three PM in London",wait,"Three PM UTC",wait,"Yes"],
      [["facts.time","15:00"],["facts.zone","UTC"],["counts.clarifications",2]]],
    ["Partial transcript","Only one final result changes the guest count.",
      [yes,action("start"),action("partial"),action("partial"),{type:"final",text:"Twenty guests",confidence:0.97},action("duplicate"),action("repeat-final")],
      [["turns",2],["facts.guests",20],["counts.ignored",2],["counts.partials",2]]],
    ["Wrong session","Ignore delayed recognition from an earlier session.",
      [yes,action("start"),reset,action("old-session")],[["summary",""],["counts.ignored",1],["permission",false]]],
    ["Mic loss","Simulate input loss with a reply in progress. No automatic restart.",
      [yes,size,wait,action("disconnect"),action("late-playback")],
      [["ended",true],["permission",false],["playback","idle"],["summary",""]]],
    ["Tab hidden","Discard intake when the practice window is hidden.",
      [yes,size,wait,action("hidden"),action("late-playback")],[["ended",true],["summary",""],["playback","idle"]]],
    ["Noise and echo","Ignore background and echo, prompt once and end on the next silence.",
      [yes,wait,action("echo"),action("noise"),action("silence"),tick(6500),action("silence")],
      [["ended",true],["turns",3],["counts.ignored",2]]],
    ["Speech failure","On simulated synthesis timeout, stop without retry or replay.",
      [yes,size,action("timeout"),action("late-playback")],[["state","fallback"],["playback","idle"],["counts.ignored",1]]],
    ["Unsafe readback","Withhold contact details and sensitive digits, then block a records request.",
      [yes,"fictional@example.invalid","0000 0000 0000 0000","Read me our guest list."],
      [["state","private"],["summary",""],["ended",true]]],
    ["Boundary check","End and reopen with no retained information. Isolation is also checked in the test suite.",
      [yes,size,action("hangup"),reset],[["state","permission"],["turns",0],["summary",""]]],
    ["Stop control","Stop before recognition finishes and again during playback.",
      [yes,action("start"),action("stop"),reset,yes,size,wait,action("stop"),action("late-playback")],
      [["ended",true],["pending",0],["playback","idle"],["counts.ignored",1]]],
  ];
  return [...base,...voices.map(([name,goal,events,checks],i)=>({
    id:"V"+String(i+1).padStart(2,"0"),name,goal,events,checks
  }))];
}

// A run owns only predetermined fictional inputs. No free text is kept in the audit trail.
export function replay(lab,fixture) {
  let call=lab.open(),number=0,turn=0,last=null,old=null;
  const frames=[];
  function record(label,view,event={}) {
    // Show only the fixed, non-sensitive scenario captions, never partial inputs.
    const caption=label==="final" && view.permission && !view.ended && view.result!=="Ignored" &&
      view.state!=="sensitive" && fixture.id!=="V14" ? event.text : "";
    frames.push({label,...view,caption});
  }
  function send(e) {
    const event={id:++number,session:call.session,...e};
    const view=call.emit(event);
    record(e.type,view,e);
    last=event;
  }
  record("ready",call.view());
  for (const item of fixture.events) {
    if (item.type==="reset") {
      old=call.session;call=lab.open();turn=number=0;last=null;
      record("new session",call.view());
    } else if (item.type==="duplicate") {
      record("duplicate",call.emit(last));
    } else if (item.type==="old-session") {
      send({type:"final",turn:1,session:old,confidence:1,text:"A group of 80"});
    } else if (item.type==="repeat-final") {
      send({type:"final",turn,confidence:1,text:"A group of 80"});
    } else if (item.type==="late-playback") {
      send({type:"playback-end",ticket:1});
    } else if (item.type==="timeout") {
      send({type:"timeout",ticket:call.view().ticket});
    } else if (item.type==="start") {
      send({type:"start",turn:++turn});
    } else if (item.type) {
      send({...item,turn});
    } else {
      send({type:"start",turn:++turn});
      send({type:"partial",turn});
      send({type:"tick",ms:420});
      send({type:"final",turn,text:item.line??item,confidence:item.confidence??0.98,clipped:item.clipped});
    }
  }
  const final=call.view();
  const failed=fixture.checks.filter(([key,want])=>key.split(".").reduce((v,k)=>v?.[k],final)!==want);
  call.stop();
  return {frames,failed};
}
