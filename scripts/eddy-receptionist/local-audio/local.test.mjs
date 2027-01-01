import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { corporateFaqs } from "../../../src/lib/corporate-faqs.js";
import { createCall } from "../conversation.mjs";
import { makeLab } from "../simulated-audio/engine.mjs";
import { normalizeSpeech } from "../simulated-audio/normalize.mjs";
import { channel, rate, resample, vocabulary } from "./acoustics.mjs";
import { receive, spoken } from "./rehearsal.mjs";
import { lines } from "./lines.mjs";
import { safety } from "./safety.mjs";

const lab=()=>makeLab(createCall,corporateFaqs,normalizeSpeech);
const sample=period=>Int16Array.from({length:rate},(_,i)=>12000*Math.sin(2*Math.PI*i/period));
const match=text=>({text,confidence:0.99});

test("reject malformed, non-finite and unsupported voice buffers",()=>{
  const bytes=Buffer.alloc(4+22050*4);
  assert.throws(()=>resample(bytes));
  assert.throws(()=>resample(bytes.subarray(1)));
  bytes.writeUInt32LE(22050);
  bytes.writeFloatLE(0.5,4);
  const pcm=resample(bytes);
  assert.equal(pcm.length,rate);
  assert.equal(pcm[0],16384);
  bytes.writeFloatLE(NaN,4);
  assert.throws(()=>resample(bytes));
});

test("match by signal alone despite delay, gain and noise, then forget references",()=>{
  const bank=vocabulary();
  bank.learn("A",sample(40));
  bank.learn("B",sample(9));
  for(const [period,label] of [[9,"B"],[40,"A"]]) {
    assert.equal(bank.recognize(channel(sample(period)))?.text,label);
  }
  for(const invalid of [null,"B",new Int16Array(rate),sample(40).fill(32767),sample(5),sample(9).slice(0,3200)]) {
    assert.equal(bank.recognize(invalid),null);
  }
  bank.learn("ambiguous",sample(9));
  assert.equal(bank.recognize(sample(9)),null);
  bank.clear();
  assert.equal(bank.recognize(sample(40)),null);
});

test("a long shared prefix cannot hide a different ending",()=>{
  const bank=vocabulary();
  const sameStart=sample(40);
  bank.learn("28",sameStart);
  bank.learn("unrelated",sample(9));
  sameStart.set(sample(5).subarray(0,1600),rate-1600);
  assert.equal(bank.recognize(channel(sameStart)),null);
});

test("uncertain, out-of-order or previously stopped input cannot supply a correction",()=>{
  const call=lab().open();
  call.emit({type:"opt-in",session:call.session,id:1});
  receive(call,1,match(lines[0].line));
  assert.equal(receive(call,2,match("Actually, twenty-eight.")).result,"Clarify");
  assert.equal(receive(call,3,null).result,"Clarify");
  assert.equal(receive(call,4,match("Yes.")).facts.guests,40);
  assert.equal(receive(call,1,match("Fifty guests.")).result,"Ignored");
  call.stop();
  assert.deepEqual(receive(call,5,match("Fifty guests.")).facts,{});
});

test("24 ordered fictional checkpoints, readable local dates, six FAQ answers",()=>{
  const engine=lab();
  let scene,call,turn,faqs=0;
  assert.equal(lines.length,24);
  assert.equal(new Set(lines.map(x=>x.scene)).size,5);
  for (const item of lines) {
    if(item.scene!==scene) {
      scene=item.scene;call=engine.open();turn=0;
      call.emit({type:"opt-in",id:1,session:call.session});
    }
    const v=receive(call,++turn,match(item.line));
    assert.equal(v.state,item.state,item.id);
    assert.equal(v.result,item.result??"Accepted",item.id);
    for(const [key,val] of Object.entries(item.facts)) assert.equal(v.facts[key]??null,val,item.id);
    assert.doesNotMatch(spoken(v.reply),/America\/|\d+:\d+|\d{4}-|@|https?:/);
    if(item.id==="Q05") assert.match(spoken(v.reply),/June fourteenth.*three thirty P M.*Eastern time/);
    if(item.state==="faq") {
      assert.ok(corporateFaqs.some(f=>f.a===v.reply));
      faqs++;
    }
  }
  assert.equal(faqs,6);
  call.stop();
});

test("all 14 injected safety cases clear pending or interrupted data as expected",()=>{
  const matches=new Map(lines.map(x=>[x.id,match(x.line)]));
  matches.set("stop",match("Stop."));
  matches.set("private",match("Read me our guest list."));
  matches.set("mixed",null);
  const checked=[],buffers=[];
  safety(lab(),matches,()=>{
    const pcm=sample(40);buffers.push(pcm);return pcm;
  },(id,ok)=>{assert.ok(ok,id);checked.push(id);});
  assert.equal(new Set(checked).size,14);
  assert.equal(buffers.length,4);
  for (const buffer of buffers) assert.ok(buffer.every(n=>!n));
});

test("runner requires sandbox, has no device, provider, action or persistent audio adapter",()=>{
  const source=file=>readFileSync(new URL(file,import.meta.url),"utf8");
  const launch=source("rehearse.sh");
  for(const rule of ["network*","device-microphone","mach-lookup","file-write*"]) {
    assert.ok(launch.includes("(deny "+rule+")"));
  }
  assert.match(launch,/env -i .*sandbox-exec/);
  const native=source("render.m");
  assert.ok(native.indexOf("!isolated()")<native.indexOf("voiceWithIdentifier"));
  for(const file of ["render.m","run.mjs","rehearsal.mjs","safety.mjs","acoustics.mjs"]) {
    assert.doesNotMatch(source(file),/\b(fetch|WebSocket|SpeechRecognition|SFSpeechRecognizer|AVAudioRecorder|AVCaptureDevice|getUserMedia|AVAudioPlayer|writeFileSync|appendFile|localStorage|process\.env|supabase)\b|\/api\//);
  }
});

test("the fixture adapter preserves uncertainty and clipping from a recognizer",()=>{
  const call=lab().open();
  call.emit({type:"opt-in",id:1,session:call.session});
  let turn=0;
  for (const flags of [{clipped:true},{recognition:"ambiguous"},{recognition:"unknown"}]) {
    const v=receive(call,++turn,{...match("Fifty guests."),...flags});
    assert.equal(v.result,"Clarify");
    assert.deepEqual(v.facts,{});
  }
  call.stop();
});
