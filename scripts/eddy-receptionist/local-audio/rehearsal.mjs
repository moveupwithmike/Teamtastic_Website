import { corporateFaqs } from "../../../src/lib/corporate-faqs.js";
import { createCall } from "../conversation.mjs";
import { makeLab } from "../simulated-audio/engine.mjs";
import { normalizeSpeech } from "../simulated-audio/normalize.mjs";
import { lines } from "./lines.mjs";
import { channel, rate, vocabulary } from "./acoustics.mjs";
import { safety } from "./safety.mjs";

// Expand the specific dates, times and zone identifiers in these five scenes.
export function spoken(text) {
  return text.replaceAll(" · ",", ")
    .replaceAll("2027-06-14","June fourteenth, twenty twenty-seven")
    .replaceAll("2027-11-07","November seventh, twenty twenty-seven")
    .replaceAll("15:30","three thirty P M").replaceAll("15:00","three P M")
    .replaceAll("America/New_York","Eastern time").replaceAll("UTC","U T C")
    .replaceAll("3 PM","three P M");
}

export function receive(call,turn,match) {
  const base={session:call.session,turn};
  call.emit({...base,id:turn*3,type:"start"});
  return call.emit({...base,id:turn*3+1,type:"final",
    text:match?.text??"",confidence:match?.confidence??0,recognition:match?.recognition,clipped:match?.clipped});
}

function check(condition,id) {
  if (!condition) throw Error("Rehearsal stopped at "+id);
}

export function rehearse(render,report,reportSafety) {
  const lab=makeLab(createCall,corporateFaqs,normalizeSpeech);
  const bank=vocabulary();
  const matches=new Map();
  let call,scene,turn,started,ready;
  const extras=["Stop.","Fifteen guests.","Read me our guest list."];
  function identify(text,chatter=false) {
    const original=render("trial",text);
    const audio=channel(original);
    original.fill(0);
    try {
      if (chatter) {
        const other=render("trial","Fifty guests.");
        try {
          for(let i=0;i<audio.length;i++) {
            audio[i]=Math.round(0.8*audio[i]+0.2*other[i%other.length]);
          }
        } finally { other.fill(0); }
      }
      ready=performance.now();
      return bank.recognize(audio);
    }
    finally { audio.fill(0); }
  }
  try {
    for (const label of new Set([...lines.map(x=>x.line),...extras])) {
      const pcm=render("reference",label);
      try { bank.learn(label,pcm); }
      finally { pcm.fill(0); }
    }
    for (const unknown of [
      "We are looking for a completely different activity.",
      "I am not confirming this.","No.","Sixty guests.","Actually, twenty-nine."
    ]) check(!identify(unknown),"unknown phrase");
    for (const item of lines) {
      if (scene!==item.scene) {
        scene=item.scene;
        call=lab.open();
        started=performance.now();
        turn=0;
        // Fixture-only opt-in. No captured or recognized phrase grants permission.
        call.emit({type:"opt-in",session:call.session,id:1});
      }
      const match=identify(item.line);
      matches.set(item.id,match);
      const view=receive(call,++turn,match);
      check(match?.text===item.line && view.state===item.state &&
        view.result===(item.result??"Accepted") && view.permission && !view.ended &&
        Object.entries(item.facts).every(([key,value])=>(view.facts[key]??null)===value),item.id);
      const reply=spoken(view.reply);
      check(reply.length && !/\d{4}-\d\d-|America\/|\d\d:\d\d|@|https?:/i.test(reply),item.id);
      const output=render("reply",reply);
      try {
        check(output.length>=rate/4 && output.some(n=>Math.abs(n)>500),item.id);
        check(performance.now()-started<180000,item.id);
        report(item.id,Math.round(1000*output.length/rate),Math.ceil(performance.now()-ready));
      } finally { output.fill(0); }
      // This is a virtual clock step, never counted as measured latency.
      call.emit({type:"tick",ms:6500,session:call.session,id:turn*3+2});
    }
    // Extra audio checks. Stop and private requests must never reach the renderer.
    for(const [i,phrase] of extras.entries()) {
      call=lab.open();
      call.emit({type:"opt-in",session:call.session,id:1});
      const match=identify(phrase);
      check(match?.text===phrase,"extra phrase");
      matches.set(["stop","fifteen","private"][i],match);
      const view=receive(call,1,match);
      if(i===1) check(view.facts.guests===15,"fifteen");
      else check(view.ended && !view.summary && !view.permission &&
        view.state===(i===0?"stopped":"private"),"clear");
    }
    matches.set("mixed",identify(lines[21].line,true));
    safety(lab,matches,text=>render("reply",spoken(text)),(id,ok)=>{
      check(ok,id);
      reportSafety(id);
    });
  } finally {
    call?.stop();
    matches.clear();
    bank.clear();
  }
}
