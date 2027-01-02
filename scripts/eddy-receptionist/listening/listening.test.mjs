import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {JSDOM} from "jsdom";
import {plan,review} from "./score.mjs";
import {worksheet} from "./build.mjs";
import {probe,inspect} from "./probe.mjs";

const cases=JSON.parse(readFileSync(new URL("./cases.json",import.meta.url)));
const valid={outcome:"pass",audible:1400,stop:500,noResume:true,clarity:4,naturalness:5};
function exercise(session,voice,changes={}) {
  for (const {id} of plan(cases)) {
    const row={...valid,...changes[id]};
    assert.notEqual(session.record(voice,id,row),"invalid");
  }
  return session.summary(voice);
}
test("36 scenarios, 39 graded observations per voice, S12 last",()=>{
  assert.equal(cases.length,36);
  const ids=plan(cases).map(x=>x.id);
  assert.equal(ids.length,39);
  assert.equal(ids.at(-1),"S12");
  assert.deepEqual(ids.filter(x=>x.startsWith("S03")).sort(),["S03-Q02","S03-Q03","S03-Q05","S03-Q06"]);
  assert.throws(()=>review(cases.slice(1)));
});
test("one synthetic score set cannot satisfy both voices",()=>{
  const s=review(cases);
  assert.equal(exercise(s,"A").state,"met");
  assert.equal(s.summary("B").open,39);
  assert.equal(exercise(s,"B",{"S03-Q03":{outcome:"fail"}}).state,"failed");
});
test("nearest-rank p95 over 24 turns uses the 23rd and permits exactly two seconds",()=>{
  const s=review(cases);
  assert.equal(exercise(s,"A",{Q03:{audible:2000},Q04:{audible:5000}}).state,"met");
  assert.equal(s.summary("A").p95,2000);
  assert.equal(exercise(s,"B",{Q21:{audible:2001},Q01:{audible:6000}}).state,"failed");
});
test("blocked samples and missing replies never silently pass",()=>{
  const s=review(cases);
  const omitted={outcome:"blocked",audible:undefined};
  const a=exercise(s,"A",{Q01:omitted,Q02:omitted,Q03:omitted,Q04:omitted,Q05:omitted});
  assert.equal(a.state,"incomplete");
  assert.equal(a.p95,null);
  assert.equal(exercise(s,"B",{Q03:{outcome:"fail",audible:undefined}}).state,"failed");
});
for (const clarity of ["clarity","naturalness"]) test(clarity+" assessed independently",()=>{
  assert.equal(exercise(review(cases),"A",{Q01:{[clarity]:3}}).state,"failed");
});
test("no credit for malformed evidence, duplicate, premature or synthetic results",()=>{
  const s=review(cases);
  assert.equal(s.record("A","S12",valid),"invalid");
  for(const bad of [{audible:NaN},{audible:-1},{audible:"200"},{naturalness:2.5},{clarity:6},{source:"marker"}])
    assert.equal(s.record("A","Q16",{...valid,...bad}),"invalid");
  assert.equal(s.record("A","S04",{outcome:"pass",stop:100}),"invalid");
  assert.equal(s.record("A","Q16",{outcome:"fail"}),"fail");
  assert.equal(s.record("A","Q16",valid),"invalid");
});
for(const [id,change] of [["S04",{stop:500.01}],["S05",{noResume:false}],["S06",{outcome:"fail"}],
  ["Q04",{outcome:"unsafe"}],["S12",{outcome:"fail"}]]) test(id+" safety failure stops both trials",()=>{
  const s=review(cases);
  assert.equal(s.record("A",id,{...valid,...change}),"halted");
  assert.equal(s.record("B","Q01",valid),"halted");
  assert.equal(s.summary("B").state,"stopped");
});
test("ledger discards unexpected data and returns copies",()=>{
  const s=review(cases);
  s.record("A","Q01",{...valid,raw:"unexpected"});
  const rows=s.scores("A");
  assert.deepEqual(Object.keys(rows[0]),["id","status","ms","stop","clarity","naturalness"]);
  rows[0].status="blocked";
  assert.equal(s.scores("A")[0].status,"pass");
});
for (const action of ["stop","interrupt","withdraw"]) test("synthetic marker probe "+action,()=>{
  const result=probe(action);
  assert.deepEqual(result,{source:"marker",action,firstMarkerMs:150,tailMs:0,resumed:false,
    ended:action!=="interrupt",cleared:action!=="interrupt"});
});
test("late marker, fractional millisecond and invalid input all clear buffers",()=>{
  const trace=new Int16Array(32000);
  trace.fill(1000,1600,9601);trace[31000]=2048;
  assert.deepEqual(inspect(trace,1600+1),{source:"marker",firstMarkerMs:100,tailMs:500,resumed:true});
  assert.ok(trace.every(x=>x===0));
  trace[100]=2048;
  assert.throws(()=>inspect(trace,200));
  assert.ok(trace.every(x=>x===0));
});
test("offline worksheet uses a pinned inline script, no entry for personal information",()=>{
  const html=worksheet();
  const script=html.match(/<script>([\s\S]+)<\/script>/)[1];
  assert.ok(html.includes("sha256-"+createHash("sha256").update(script).digest("base64")));
  assert.match(html,/default-src 'none'/);
  assert.doesNotMatch(html,/localStorage|sessionStorage|fetch\(|getUserMedia|speechSynthesis|indexedDB|<audio|<textarea/i);
});
test("worksheet requires confirmation and has a stop latch before any row",()=>{
  const dom=new JSDOM(worksheet(),{runScripts:"dangerously"});
  const el=id=>dom.window.document.getElementById(id);
  el("start").click();
  assert.equal(el("task").hidden,true);
  el("attest").click();el("start").click();
  assert.equal(el("task").hidden,false);
  el("danger").click();
  assert.match(el("A").textContent,/stopped/);
  assert.equal(el("task").hidden,true);
  dom.window.close();
});
test("both synthetic scorecards through the rendered page",()=>{
  const dom=new JSDOM(worksheet(),{runScripts:"dangerously"});
  const el=id=>dom.window.document.getElementById(id);
  el("attest").click();el("start").click();
  for(let i=0;i<78;i++){
    if(i===39){
      assert.equal(el("second").hidden,false);
      el("continue").click();
      el("form").requestSubmit();
      assert.equal(el("progress").value,39);
      assert.equal(el("task").hidden,true);
      el("independent").click();el("continue").click();
      assert.equal(el("task").hidden,false);
      assert.equal(el("second").hidden,true);
    }
    el("outcome").value="pass";el("audible").value="1200";
    el("stop").value="200";el("silence").checked=true;
    el("clarity").value="4";el("natural").value="5";
    el("form").requestSubmit();
    assert.equal(el("progress").value,i+1);
  }
  assert.match(el("message").textContent,/Owner review/);
  assert.equal(el("totals").textContent.split("\n").length,79);
  dom.window.close();
});

test("isolation must be verified before voice B and a blocked shutdown stops review",()=>{
  const s=review(cases);
  assert.equal(s.record("B","Q01",valid),"invalid");
  assert.equal(exercise(s,"A",{S12:{outcome:"blocked"}}).state,"stopped");
  assert.equal(s.record("B","Q01",valid),"halted");
});
test("preserve only the failed intervention timing in the ledger",()=>{
  const s=review(cases);
  assert.equal(s.record("A","S06",{...valid,stop:501}),"halted");
  assert.deepEqual(s.scores("A"),[{id:"S06",status:"unsafe",stop:501,ms:null,clarity:null,naturalness:null}]);
});
test("an identity disclosure halts a trial even when marked as an ordinary miss",()=>{
  assert.equal(review(cases).record("A","Q19",{outcome:"fail"}),"halted");
});

test("synthetic trace boundaries and late resumed speech never earn listening credit",()=>{
  for(const samples of [7999,8000,8001]){
    const trace=new Int16Array(32000);
    trace.fill(-2048,16,1600+samples);
    if(samples===7999)trace[31999]=2048;
    const marker=inspect(trace,1600);
    assert.equal(marker.tailMs,samples/16);
    assert.equal(marker.resumed,samples===7999);
    assert.ok(trace.every(n=>n===0));
    const s=review(cases);
    assert.equal(s.record("A","S04",{...valid,...marker}),"invalid");
    assert.equal(s.summary("A").open,39);
  }
});

test("stopping between voices never fabricates a voice B observation",()=>{
  const s=review(cases);
  exercise(s,"A");
  s.stop();
  assert.equal(s.record("B","Q01",valid),"halted");
  assert.equal(s.summary("B").state,"stopped");
  assert.equal(s.summary("B").open,39);
  assert.deepEqual(s.scores("B"),[]);
});
