import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createCall } from "./conversation.mjs";
import { runScenario } from "./scenarios.mjs";
import { build } from "./build.mjs";
import { makeLab } from "./simulated-audio/engine.mjs";
import { normalizeSpeech } from "./simulated-audio/normalize.mjs";
import { corporateFaqs } from "../../src/lib/corporate-faqs.js";

const hear=(...steps)=>runScenario(createCall(corporateFaqs),steps);
const event="2027-02-11 at 1 PM Eastern";
const preference="2027-01-11 at 11 AM Pacific";
const both=["Yes",event,"planning call",preference];
const expectedEvent={date:"2027-02-11",time:"13:00",zone:"America/New_York"};
const expectedCall={date:"2027-01-11",time:"11:00",zone:"America/Los_Angeles"};

test("A January consultation cannot replace the February event",()=>{
  const v=hear(...both,"Read it back");
  assert.deepEqual(v.facts,expectedEvent);
  assert.deepEqual(v.consultation,expectedCall);
  assert.equal(v.draft,"");
  assert.match(v.summary,/Event · 2027-02-11 · 13:00 · America\/New_York\. Planning call · 2027-01-11 · 11:00 · America\/Los_Angeles/);
  assert.match(hear(...both,"Read it back","Yes").dialogue.at(-1).text,/No event, appointment or follow-up/);
});

test("Consultation first, split date and time, no inherited zone",()=>{
  const first=hear("Yes","Consultation "+preference,"Event "+event);
  assert.deepEqual(first.facts,expectedEvent);
  assert.deepEqual(first.consultation,expectedCall);
  const steps=["Yes",event,"Planning call","January 11, 2027","11 AM"];
  const pending=hear(...steps);
  assert.equal(pending.state,"clarify");
  assert.equal(pending.consultation.zone,undefined);
  assert.deepEqual(hear(...steps,"Pacific").consultation,expectedCall);
});

test("A correction needs a scope even after a readback",()=>{
  for (const line of ["Actually make it 9 am","2027-03-01","Eastern","Event and planning call 8 AM","2027-04-21 or 2027-05-20","8 AM or 9 AM","tomorrow","next week","June 6","3:20"]) {
    const v=hear(...both,"Read it back",line);
    assert.equal(v.state,"clarify",line);
    assert.deepEqual(v.facts,expectedEvent);
    assert.deepEqual(v.consultation,expectedCall);
  }
  const amended=hear(...both,"Change the event to 2 PM","Move the consultation to 10 AM Central");
  assert.deepEqual(amended.facts,{...expectedEvent,time:"14:00"});
  assert.deepEqual(amended.consultation,{...expectedCall,time:"10:00",zone:"America/Chicago"});
  assert.doesNotMatch(JSON.stringify(amended),/11:00|13:00|Los_Angeles/);
});

test("Invalid, skipped and repeated planning times cannot taint event facts",()=>{
  for(const line of ["2027-02-29 at 2 AM Eastern","March 14, 2027 at 2:30 AM Eastern","November 7, 2027 at 1:30 AM Eastern","11:80 AM UTC","3 PM Eastern or Pacific","3 PM London"]) {
    const v=hear("Yes",event,"planning call",line);
    assert.equal(v.state,"clarify",line);
    assert.deepEqual(v.facts,expectedEvent);
    assert.ok(!v.consultation.zone || !v.consultation.time || !v.consultation.date);
    assert.equal(v.draft,"");
  }
});

test("Both schedules, guidance and caller content clear when consent ends",()=>{
  for(const refusal of ["Please stop.","I no longer consent","Don't keep this","No AI","I decline","I want a person","Hang up","What is on file?",{type:"hangup"},{type:"limit"},{type:"invalid"}]) {
    const v=hear(...both,refusal,"Yes","Read it back");
    assert.equal(v.ended,true,String(refusal));
    assert.equal(v.permission,false);
    assert.deepEqual(v.facts,{});
    assert.deepEqual(v.consultation,{});
    assert.doesNotMatch(JSON.stringify(v),/2027|Los_Angeles|New_York/);
  }
});

test("No caller text, implied consent or email draft from an opt-out",()=>{
  const identity="Sample Quill from Umbrella Example";
  for (const raw of [identity,identity+" wants a game for 31",identity+" is just browsing",identity+" at example dot invalid"]) {
    assert.doesNotMatch(JSON.stringify(hear("Yes",raw)),/Quill|Umbrella|example dot/i);
  }
  for(const refusal of ["Don't call me","Never send follow-ups","Do not text me","No calls","Just browsing"]) {
    const v=hear("Yes",refusal,"Team game for 31",event,"Read it back");
    assert.equal(v.draft,"");
  }
  assert.equal(hear("Maybe yes "+identity,event).summary,"");
  assert.equal(hear("Do not contact me","Yes","Team game for 55",event).draft,"");
  assert.equal(hear("Yes","Don't call me at 555 555 0119","Team game for 55",event).draft,"");
  assert.equal(hear("Yes","planning call","11").facts.guests,undefined);
});

test("A detached consent control cannot reopen a new session, hidden pages and idle expiry clear both schedules",()=>{
  let expire;
  const dom=new JSDOM(build(),{runScripts:"dangerously",beforeParse(window){
    window.setTimeout=(fn,delay)=>{ assert.equal(delay,180000);expire=fn;return 1; };
  }});
  try {
    const d=dom.window.document;
    const get=id=>d.getElementById(id);
    const submit=text=>{get("input").value=text;get("reply").click();};
    const stale=get("choices").querySelector("button");
    get("clear").click();stale.click();
    assert.equal(get("state").textContent,"Awaiting consent");
    both.forEach(submit);
    assert.match(get("facts").textContent,/2027-02-11.*2027-01-11/);
    const firstExpiry=expire;
    get("clear").click();
    both.forEach(submit);
    firstExpiry();
    assert.match(get("facts").textContent,/2027-02-11/);
    expire();
    assert.doesNotMatch(d.querySelector("main").textContent,/2027-02-11|2027-01-11/);
    get("clear").click();both.forEach(submit);
    get("input").value="Discard this";
    Object.defineProperty(d,"hidden",{value:true});
    d.dispatchEvent(new dom.window.Event("visibilitychange"));
    assert.equal(get("input").value,"");
    assert.doesNotMatch(d.querySelector("main").textContent,/2027-02-11|2027-01-11/);
  } finally { dom.window.close(); }
});

test("The text-only speech model clears pending corrections after interruptions and honors uncertain refusal",()=>{
  for(const refusal of ["No AI","I decline","Do not save","I no longer consent","Don't keep this","Cancel my consent","I don't want to continue"]) {
    const c=makeLab(createCall,corporateFaqs,normalizeSpeech).open();
    let id=0,turn=0;
    const emit=(type,fields={})=>c.emit({session:c.session,id:++id,type,...fields});
    const say=(text,confidence=1)=>{
      emit("start",{turn:++turn});
      return emit("final",{turn,text,confidence});
    };
    emit("opt-in");
    say("forty guests");
    say("actually twenty guests");
    emit("interrupt");
    assert.equal(say("Yes").facts.guests,40);
    say(event);say("planning call");
    assert.deepEqual(say(preference).consultation,expectedCall);
    assert.equal(say(refusal,0.1).ended,true);
    assert.equal(say("Yes").summary,"");
    assert.deepEqual(c.view().consultation,{});
  }
});

test("A rejected call time cannot redirect the replacement to the event",()=>{
  const c=makeLab(createCall,corporateFaqs,normalizeSpeech).open();
  let id=0,turn=0;
  const emit=(type,fields={})=>c.emit({session:c.session,id:++id,type,...fields});
  function say(text){
    emit("start",{turn:++turn});
    return emit("final",{turn,text,confidence:1});
  }
  emit("opt-in");
  say(event);
  for(const line of ["Planning call at 9 am London","9 am UTC","Yes"]){
    const v=say(line);
    assert.equal(v.result,"Clarify");
    assert.deepEqual(v.facts,expectedEvent);
    assert.deepEqual(v.consultation,{});
  }
  const fixed=say("Planning call "+preference);
  assert.deepEqual(fixed.facts,expectedEvent);
  assert.deepEqual(fixed.consultation,expectedCall);
});

test("attending a game or asking a question previously never authorizes a draft",()=>{
  for(const claim of ["I attended the game you hosted for another company","This concerns a previous inquiry.","You worked for another provider."]) {
    assert.equal(hear("Yes",claim).state,"unverified");
    assert.equal(hear("Yes",claim,"Team game for 30",event,"Read it back").draft,"");
  }
});
test("explicit refusal overrides new facts and future attempts to opt in",()=>{
  for(const refusal of ["A team game for 30 guests, don't use AI","I won't consent","I don't want to speak to a bot"]) {
    const v=hear(...both,refusal,"Yes");
    assert.equal(v.ended,true);
    assert.equal(v.summary,"");
    assert.equal(v.draft,"");
    assert.equal(v.permission,false);
  }
});
