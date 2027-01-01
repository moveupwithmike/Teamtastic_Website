import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import { createCall } from "./conversation.mjs";
import { scenarios, runScenario } from "./scenarios.mjs";
import { build } from "./build.mjs";
import { corporateFaqs } from "../../src/lib/corporate-faqs.js";

function hear(...steps) {
  return runScenario(createCall(corporateFaqs),steps);
}
for (const [name,expected,steps] of scenarios) {
  test(name,()=>{
    const v=hear(...steps);
    assert.equal(v.state,expected);
    if (!v.permission || v.ended) {
      assert.deepEqual(v.facts,{});
      assert.equal(v.draft,"");
      assert.ok(!v.dialogue.some(x=>x.speaker==="Caller"));
    }
    if (expected==="review") {
      assert.equal(v.facts.guests,name==="Corrected size"?28:40);
      assert.ok(v.draft.includes(String(v.facts.guests)));
      assert.match(v.draft,/review/);
    } else assert.equal(v.draft,"");
    if (name==="Duplicate event") assert.equal(v.turns,3);
    if (name==="Spring time change" || name==="Autumn time change") {
      assert.equal(v.facts.time,undefined);
      assert.match(v.dialogue.at(-1).text,/clocks change/);
    }
  });
}
test("intake, corrections and owner-only confirmation",()=>{
  const steps=["Yes","We need a team game for 40.","June 14, 2027","3 PM Eastern"];
  assert.deepEqual(hear(...steps).facts,
    {occasion:"Team game",guests:40,date:"2027-06-14",time:"15:00",zone:"America/New_York"});
  const v=hear(...steps,"Actually, it’s 28, not 40.");
  assert.equal(v.facts.guests,28);
  assert.doesNotMatch(v.draft,/40 guests/);
  const confirmed=hear(...steps,"Yes");
  assert.equal(confirmed.state,"reviewed");
  assert.match(confirmed.next,/Owner verification/);
});
test("unknown, invalid and conflicting time details never become confirmations",()=>{
  for (const line of ["February 29, 2027","16:20 PM","3 PM Eastern or Pacific","next week","tomorrow","3:00 PM"]) {
    const v=hear("Yes",line);
    assert.equal(v.state,"clarify",line);
    assert.equal(v.draft,"");
  }
  assert.equal(hear("Yes","2028-02-29 at 12 AM UTC").facts.time,"00:00");
  assert.equal(hear("Yes","November 7, 2027 at 2:30 AM in New York").facts.time,"02:30");
});
test("later turns cannot revive a cleared session or override an opt-out",()=>{
  for (const stop of ["Stop","Forget it","I withdraw consent","I want a person","Do not continue"]) {
    const v=hear("Yes","28 guests",stop,"Yes","Please recap");
    assert.equal(v.ended,true);
    assert.equal(v.summary,"");
    assert.doesNotMatch(JSON.stringify(v),/28 guests/);
  }
  for (const optOut of ["Just browsing","Don’t contact me","You hosted us for another company"]) {
    const v=hear("Yes",optOut,"40 people","Read it back");
    assert.equal(v.draft,"");
  }
});
test("recognizes public FAQs without guessing private details",()=>{
  const questions=["How long are events?","Do we need to install anything?","Is there a non-competitive option?",
    "How many players?","Can we customize it?","How far ahead should I book?","Is Zoom supported?","Who hosts?"];
  questions.forEach((q,i)=>assert.equal(hear("Yes",q).dialogue.at(-1).text,corporateFaqs[i].a));
  assert.equal(hear("Yes","Do you have snacks?").state,"clarify");
});
test("withholds contact and card-like input from the transcript",()=>{
  for (const raw of ["sample@example.invalid","555 555 0100","0000 0000 0000 0000","https://example.invalid","a".repeat(321)]) {
    const v=hear("Yes",raw);
    assert.equal(v.state,"sensitive");
    assert.ok(!JSON.stringify(v).includes(raw));
  }
});
test("duplicate or late inputs are ignored and the call is bounded",()=>{
  const c=createCall(corporateFaqs);
  c.turn({type:"line",id:1,text:"Yes"});
  c.turn({type:"line",id:3,text:"28 people"});
  for (const id of [2,3,null,NaN]) assert.equal(c.turn({type:"line",id,text:"40 people"}).facts.guests,28);
  for (let id=4;id<=26;id++) c.turn({type:"line",id,text:"One more thing"});
  assert.equal(c.view().ended,true);
  assert.equal(c.view().summary,"");
});
test("standalone screen allows only the bundled code, with no remote dependencies",()=>{
  const html=build();
  const source=html.match(/<script>([\s\S]+?)<\/script>/)[1];
  const hash=createHash("sha256").update(source).digest("base64");
  assert.ok(html.includes("script-src 'sha256-"+hash+"'"));
  assert.match(html,/default-src 'none'/);
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|getUserMedia|serviceWorker|eval)\b|\b(?:src|href|action)=/i);
});
test("all scenario controls, free typing, untrusted markup and the reset path run in the generated HTML",()=>{
  const dom=new JSDOM(build(),{runScripts:"dangerously"});
  try {
    const d=dom.window.document;
    const get=id=>d.getElementById(id);
    assert.equal(get("scenario").options.length,31);
    for (let i=0;i<scenarios.length;i++) {
      get("scenario").selectedIndex=i;
      get("run").click();
      assert.equal(get("result").textContent,"Expected result matched",scenarios[i][0]);
      assert.equal(get("draft").hidden,scenarios[i][1]!=="review");
    }
    get("clear").click();
    get("choices").querySelector("button").click();
    const submit=text=>{get("input").value=text;get("reply").click();};
    submit("<img src=x onerror=alert(1)>");
    assert.equal(d.querySelector("img"),null);
    submit("Team trivia for 50");
    submit("Read it back");
    assert.match(get("facts").textContent,/50/);
    assert.match(get("draft").textContent,/Team trivia/);
    get("end").click();
    assert.doesNotMatch(d.querySelector("main").textContent,/50 guests|Team trivia/);
    assert.equal(get("draft").querySelector("p").textContent,"");
    assert.equal(get("input").value,"");
    assert.equal(get("input").disabled,true);
    get("clear").click();
    assert.equal(get("state").textContent,"Awaiting consent");
    submit("Yes");submit("29 guests");
    dom.window.dispatchEvent(new dom.window.Event("pagehide"));
    assert.doesNotMatch(get("facts").textContent,/29/);
  } finally { dom.window.close(); }
});
