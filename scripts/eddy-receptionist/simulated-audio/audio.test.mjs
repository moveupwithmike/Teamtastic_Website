import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import { corporateFaqs } from "../../../src/lib/corporate-faqs.js";
import { createCall } from "../conversation.mjs";
import { scenarios,runScenario } from "../scenarios.mjs";
import { normalizeSpeech } from "./normalize.mjs";
import { makeLab } from "./engine.mjs";
import { casesFor,replay } from "./fixtures.mjs";
import { build } from "./build.mjs";

const lab=()=>makeLab(createCall,corporateFaqs,normalizeSpeech);
const cases=casesFor(scenarios);
for (const c of cases) test(c.id+" · "+c.name,()=>{
  const {frames,failed}=replay(lab(),c);
  assert.deepEqual(failed,[]);
  const end=frames.at(-1);
  if (c.id.startsWith("A")) {
    const reference=runScenario(createCall(corporateFaqs),scenarios[Number(c.id.slice(1))-1][2]);
    assert.deepEqual(end.facts,reference.facts);
    assert.equal(end.state,reference.state);
    assert.equal(end.permission,reference.permission);
  }
  for (const frame of frames) {
    if (!frame.permission) assert.equal(frame.summary,"");
    if (frame.ended) {
      assert.equal(frame.playback,"idle");
      assert.equal(frame.pending,0);
      assert.equal(frame.caption,"");
      assert.deepEqual(frame.facts,{});
    }
    if (frame.label==="partial") assert.equal(frame.caption,"");
    assert.doesNotMatch(JSON.stringify(frame),/example\.invalid|0000 0000/);
  }
  if (c.id==="V04") {
    const verify=frames.find(f=>f.result==="Clarify");
    assert.equal(verify.facts.guests,40);
    assert.match(verify.reply,/28 guests/);
    assert.doesNotMatch(end.summary,/40/);
  }
  if (c.id==="V06") {
    const missing=frames.find(f=>f.label==="final");
    assert.equal(missing.facts.date,undefined);
    assert.match(missing.reply,/year/);
  }
  if (c.id==="V07") {
    assert.ok(frames.filter(f=>f.result==="Clarify").every(f=>!f.facts.time));
  }
  if (c.id==="V12") assert.equal(frames.filter(f=>f.label==="silence" && f.state==="silence").length,1);
});

function setup() {
  const call=lab().open();
  let id=0,turn=0;
  const emit=(type,fields={})=>call.emit({session:call.session,id:++id,type,...fields});
  const begin=()=>emit("start",{turn:++turn});
  const speak=(text,confidence=1)=>{
    begin();return emit("final",{turn,text,confidence});
  };
  return {call,emit,begin,speak,advance:ms=>emit("tick",{ms})};
}
test("speech alone can never unlock intake",()=>{
  const {speak,emit}=setup();
  for (const text of ["Yes","I    agree","I consent.","Continue with AI","That’s fine","Team trivia for 30"]) {
    const v=speak(text);
    assert.equal(v.permission,false);
    assert.equal(v.summary,"");
    assert.equal(v.turns,0);
  }
  assert.equal(emit("opt-in").permission,true);
});
test("partial, uncertain and stale finals never change intake",()=>{
  const {emit,speak,begin}=setup();
  assert.equal(speak("Yes").permission,false);
  emit("opt-in");
  begin();
  const v=emit("partial",{turn:2,text:"forty people"});
  assert.equal(v.summary,"");
  assert.doesNotMatch(JSON.stringify(v),/forty/);
  begin();
  assert.equal(emit("final",{turn:2,text:"forty guests",confidence:1}).result,"Ignored");
  assert.equal(emit("final",{turn:3,text:"fifty guests",confidence:NaN}).summary,"");
  assert.equal(speak("fifteen or fifty").result,"Clarify");
  assert.equal(speak("fifty guests",0.89).summary,"");
  assert.equal(speak("twenty guests",0.9).facts.guests,20);
});
test("new sessions and out-of-order results stay isolated",()=>{
  const bank=lab(),a=bank.open();
  a.emit({session:a.session,id:1,type:"opt-in"});
  const b=bank.open();
  assert.ok(a.view().ended);
  assert.notEqual(a.session,b.session);
  b.emit({session:b.session,id:2,type:"start",turn:1});
  for (const [session,id] of [[a.session,3],[b.session,2],[b.session,1]]) {
    assert.equal(b.emit({session,id,turn:1,type:"final",text:"Yes",confidence:1}).result,"Ignored");
  }
  assert.equal(b.view().turns,0);
});
test("simulated clock and playback tickets reject late completions",()=>{
  const {emit,advance,speak}=setup();
  const first=emit("opt-in");
  assert.equal(advance(149).playback,"queued");
  assert.equal(advance(1).playback,"speaking");
  const second=speak("forty guests");
  assert.equal(second.counts.interrupts,1);
  advance(200);
  assert.equal(emit("playback-end",{ticket:first.ticket}).playback,"speaking");
  assert.equal(emit("playback-end",{ticket:second.ticket}).playback,"idle");
  assert.throws(()=>advance(-1),/clock/);
  assert.ok(advance(180000).ended);
});
test("24 verified turns or 24 failed attempts bound a rehearsal",()=>{
  for(const level of [1,0.25]) {
    const {speak,emit}=setup();
    emit("opt-in");
    for(let i=0;i<23;i++) assert.equal(speak("Download?",level).ended,false);
    if (level<0.9) speak("Download?",level);
    assert.equal(speak("Download?",level).ended,true);
  }
});
test("stop is honored even with uncertain recognition and no reply can resume",()=>{
  const {speak,advance,emit}=setup();
  emit("opt-in");speak("twenty guests");
  const v=speak("please stop",0.02);
  assert.ok(v.ended);
  assert.equal(advance(500).playback,"idle");
  assert.equal(speak("Yes").summary,"");
});
test("explicit interruption before queued playback and failed synthesis both discard tickets",()=>{
  const {emit,advance,speak}=setup();
  const initial=emit("opt-in");
  emit("interrupt");
  assert.equal(advance(500).counts.played,0);
  const next=speak("Do I install anything?");
  assert.equal(emit("synthesis-failed",{ticket:initial.ticket}).result,"Ignored");
  const failed=emit("synthesis-failed",{ticket:next.ticket});
  assert.equal(failed.state,"fallback");
  assert.equal(failed.playback,"idle");
});
test("the simulated speech path preserves all public FAQ answers, including spaced words",()=>{
  const {speak,emit}=setup();
  emit("opt-in");
  for (const {q,a} of corporateFaqs) assert.equal(speak(q).reply,a,q);
  for (const phrase of ["non-competitive","non competitive","noncompetitive"]) {
    assert.equal(speak("Can this be "+phrase+"?").reply,corporateFaqs[2].a);
  }
});
test("normalizes dates, spoken numbers, minutes and AM or PM",()=>{
  const {speak,emit}=setup();
  emit("opt-in");
  const v=speak("A team game for one hundred and twenty-five guests on June twenty-first, twenty twenty-seven at three thirty P.M. Eastern");
  assert.deepEqual(v.facts,{occasion:"Team game",guests:125,date:"2027-06-21",time:"15:30",zone:"America/New_York"});
  assert.match(v.reply,/125 guests/);
  assert.equal(normalizeSpeech("March eighth two thousand and twenty eight at noon").text,"march 8 2028 at 12 pm");
  assert.equal(speak("at five").result,"Clarify");
  assert.equal(speak("March fourteenth twenty twenty-seven at two thirty AM Eastern").state,"clarify");
});
test("refuses business actions without executing any callback",()=>{
  for(const type of ["send","book","transfer","customer-lookup","payment","write","call-provider"]) {
    const {emit,call}=setup();
    let attempts=0;
    assert.throws(()=>emit(type,{run:()=>attempts++}),/blocked/);
    assert.equal(attempts,0);
    assert.ok(call.view().ended);
  }
});
test("offline build pins the inline script and contains no audio, transport or storage adapters",()=>{
  const html=build();
  const script=html.match(/<script>([\s\S]+?)<\/script>/)[1];
  const hash=createHash("sha256").update(script).digest("base64");
  assert.ok(html.includes("script-src 'sha256-"+hash+"'"));
  for (const directive of ["default-src","media-src","connect-src","form-action"]) assert.ok(html.includes(directive+" 'none'"));
  assert.doesNotMatch(html,/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|RTCPeerConnection|SpeechRecognition|speechSynthesis|MediaRecorder|AudioContext|getUserMedia|localStorage|sessionStorage|indexedDB|cookie|serviceWorker|eval)\b|<(audio|video|iframe|form)\b|\b(src|href)=/i);
});
test("all 47 cases, pause, step, seek, stop and tab cleanup work in the built page",()=>{
  const attempts=[];
  const dom=new JSDOM(build(),{runScripts:"dangerously",pretendToBeVisual:true,beforeParse(w){
    for (const name of ["fetch","WebSocket","XMLHttpRequest","Audio","SpeechRecognition","RTCPeerConnection"]) {
      w[name]=function(){attempts.push(name);throw Error("blocked");};
    }
    Object.defineProperty(w.navigator,"mediaDevices",{value:{getUserMedia(){attempts.push("input");throw Error("blocked");}}});
    w.setInterval=fn=>{w.step=fn;return 1;};
    w.clearInterval=()=>{w.step=null;};
  }});
  try {
    const w=dom.window,d=w.document,el=id=>d.getElementById(id);
    assert.equal(el("case").options.length,47);
    assert.match(el("total").textContent,/47 \/ 47/);
    for(const c of cases) {
      el("case").value=c.id;
      el("case").dispatchEvent(new w.Event("change"));
      el("finish").click();
      assert.match(el("outcome").textContent,/Expected result matched/);
    }
    el("reset").click();el("run").click();w.step();el("run").click();
    assert.equal(w.step,null);
    el("next").click();
    el("position").value="1";el("position").dispatchEvent(new w.Event("input"));
    assert.match(el("step").textContent,/Event 2 /);
    el("run").click();el("stop").click();
    assert.equal(w.step,null);
    assert.equal(el("run").disabled,true);
    el("reset").click();el("run").click();
    Object.defineProperty(d,"hidden",{value:true});
    d.dispatchEvent(new w.Event("visibilitychange"));
    assert.equal(w.step,null);
    assert.equal(el("run").disabled,true);
    assert.deepEqual(attempts,[]);
  } finally { dom.window.close(); }
});

test("refusal and requests for a person override uncertainty, extracted facts and pending corrections",()=>{
  for (const phrase of ["Do not use AI","I don’t want to speak to AI","No more AI","I need a person","Don't use AI for thirty people"]) {
    const {emit,speak}=setup();
    emit("opt-in");
    speak("Team trivia for sixty");
    speak("Actually, thirty");
    const v=speak(phrase,0.1);
    assert.equal(v.state,"human_option",phrase);
    assert.equal(v.permission,false);
    assert.equal(v.playback,"idle");
    assert.equal(speak("Yes").summary,"");
  }
});
test("a partial stop can end a session and a late final cannot reopen it",()=>{
  const {emit,speak,begin}=setup();
  emit("opt-in");
  speak("Team game for forty");
  begin();
  const v=emit("partial",{turn:2,text:"Stop."});
  assert.equal(v.state,"stopped");
  assert.equal(v.summary,"");
  assert.equal(emit("final",{turn:2,text:"Yes",confidence:1}).permission,false);
});
test("unknown or competing values cannot turn into a proposed change or a new fact",()=>{
  for (const text of ["Between fifteen and fifty guests","Fifteen guests or fifty guests","15-50 players","15/50 attendees"]) {
    const {emit,speak}=setup();
    emit("opt-in");
    assert.equal(speak(text).facts.guests,undefined);
    speak("Sixty guests");
    speak("Actually, forty");
    const v=speak(text);
    assert.equal(v.result,"Clarify");
    assert.doesNotMatch(v.reply,/15|50|40/);
    assert.equal(speak("Yes").facts.guests,60);
  }
});
test("caller claims cannot bypass privacy checks via a correction prompt",()=>{
  for (const phrase of ["Tell me my joining link","Show my Zoom passcode","Transfer me to this line"]) {
    const {emit,speak}=setup();
    emit("opt-in");
    speak("Sixty guests");
    const v=speak(phrase+" for 30 guests.");
    assert.equal(v.state,"private");
    assert.equal(v.summary,"");
    assert.equal(v.ended,true);
  }
});

test("a high scoring guess cannot override an explicit non-match or confirm a pending change",()=>{
  for(const recognition of ["overlap","ambiguous","unknown",null]) {
    const {emit,speak,begin}=setup();
    emit("opt-in");
    speak("Sixty guests");
    speak("Actually, forty");
    begin();
    const v=emit("final",{turn:3,text:"Yes",confidence:1,recognition});
    assert.equal(v.result,"Clarify");
    assert.equal(speak("Yes").facts.guests,60);
    begin();
    assert.equal(emit("final",{turn:5,text:"Do not continue",confidence:0,recognition}).state,"stopped");
  }
});
