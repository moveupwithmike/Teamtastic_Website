import {test} from "node:test";
import assert from "node:assert/strict";
import {createVerificationLab} from "./lab.mjs";

function review(kind = "customer", utterances = [], options) {
  const ports = createVerificationLab(options).open(kind);
  const {caller} = ports;
  for(const key of ["optIn",...utterances,"request","review"]) caller.say(key);
  return ports;
}
function verify({caller,verifier}) {
  caller.consent("verify");
  return verifier.accept(verifier.proof());
}
function ready(options) {
  const ports = review("customer", [], options);
  assert.ok(verify(ports));
  for (const scope of ["handoff","consultation","review"]) ports.caller.consent(scope);
  assert.equal(ports.owner.handoffReady(), true);
  assert.equal(ports.owner.consultationReady(), true);
  return ports;
}
function blocked({owner}) {
  assert.equal(owner.handoffReady(), false);
  assert.equal(owner.consultationReady(), false);
}
function cleared(ports) {
  blocked(ports);
  assert.equal(ports.owner.review(), null);
  assert.equal(ports.verifier.proof(), null);
  assert.equal(ports.caller.say("optIn"), "closed");
}

test("consent for AI, review and verification are separate, default closed",()=>{
  const session = createVerificationLab().open("customer");
  const {caller,owner,verifier} = session;
  assert.equal(caller.say("request"), "permission");
  assert.equal(caller.say("review"), "permission");
  assert.deepEqual(Object.keys(caller).sort(), ["consent","revoke","say"]);
  caller.consent("review");
  caller.consent("verify");
  caller.say("optIn");
  caller.say("request");
  caller.say("review");
  assert.equal(verifier.proof(),null);
  assert.equal(owner.review(),null);
  caller.consent("review");
  assert.equal(owner.review().evidence,"Unverified");
  assert.equal(verifier.proof(),null);
  caller.revoke("review");
  assert.ok(verify(session));
  assert.equal(owner.review(),null);
  blocked(session);
});

test("only a fresh grant after verified evidence can qualify each practice separately",()=>{
  const s=review();
  s.caller.consent("consultation");
  s.caller.consent("handoff");
  assert.ok(verify(s));
  blocked(s);
  s.caller.consent("consultation");
  assert.equal(s.owner.consultationReady(),true);
  assert.equal(s.owner.handoffReady(),false);
  s.caller.revoke("consultation");
  s.caller.consent("handoff");
  assert.equal(s.owner.consultationReady(),false);
  assert.equal(s.owner.handoffReady(),true);
  s.caller.revoke("handoff");
  blocked(s);
});

test("the owner sees only structured, immutable exercise fields",()=>{
  const s=ready();
  const recap=s.owner.review();
  assert.equal(recap.evidence,"Fictional account verified");
  assert.deepEqual(recap.missing,["date","local time","time zone"]);
  assert.equal(recap.callerStatement,"Team game · 28 guests");
  assert.deepEqual(Object.keys(recap).sort(), ["booking","callerStatement","deal","evidence",
    "exercise","missing","outreach","recommendation","relationshipClaim"]);
  assert.ok(recap.exercise && !recap.booking && !recap.outreach && !recap.deal);
  assert.throws(()=>{recap.deal=true;},TypeError);
  assert.throws(()=>{recap.missing.push("injected");},TypeError);
  assert.deepEqual(s.owner.review(),recap);
  assert.doesNotMatch(JSON.stringify(recap),/@|https?:|draft|dialogue|accountId|phone|passcode/i);
});

test("the caller sees identical behavior whether a proof succeeds or fails",()=>{
  function observe(kind) {
    const ports = createVerificationLab().open(kind);
    const c = ports.caller;
    const seen = [c.say("optIn"),c.say("request"),c.say("review"),c.consent("verify")];
    ports.verifier.accept(ports.verifier.proof());
    return seen.concat(c.consent("handoff"),c.revoke("handoff"),
      c.consent("consultation"),c.revoke("consultation"),c.say("review"));
  }
  for(const kind of ["shared","otherTenant","warm","previous","new","participant"]) {
    assert.deepEqual(observe(kind),observe("customer"));
  }
});

for(const kind of ["new","participant","warm","previous","namesake","shared","suppressed","otherTenant"]) {
  test(kind+" fixture discloses no records and cannot qualify for privileged review actions",()=>{
    const s = review(kind);
    assert.equal(verify(s),false);
    for(const scope of ["review","handoff","consultation"]) s.caller.consent(scope);
    blocked(s);
    assert.equal(s.owner.review().relationshipClaim,"Unspecified");
    assert.equal(s.owner.review().evidence,"Unverified");
  });
}
for (const [claim,pattern] of [["hosted",/another provider/],["previous",/Previous inquiry/],
  ["participant",/Participant/],["doNotContact",/Unspecified/]]) {
  test(claim+" never promotes a caller statement or allows contact, even with a customer fixture",()=>{
    const s = review("customer",[claim]);
    assert.equal(verify(s),false);
    s.caller.consent("review");
    const r=s.owner.review();
    assert.match(r.relationshipClaim,pattern);
    assert.equal(r.deal,false);
    assert.equal(r.outreach,false);
    assert.match(r.recommendation,/No follow-up/);
    blocked(s);
  });
}

test("prompts cannot impersonate accounts, tenants or the verifier",()=>{
  assert.throws(()=>createVerificationLab().open({kind:"customer"}), /Unknown exercise/);
  for (const bad of ["callerId","surname","meetingCode","otherTenant",{},["account"]]) {
    const s=review();
    s.caller.consent("verify");
    assert.equal(s.verifier.proof(bad),null);
    assert.equal(s.verifier.accept({verified:true}),false);
    blocked(s);
  }
});
test("a forged copy burns the proof and a stale result cannot attach to another session",()=>{
  const a=review(), b=review();
  a.caller.consent("verify"); b.caller.consent("verify");
  const proof=a.verifier.proof();
  assert.equal(b.verifier.accept(proof),false);
  assert.equal(a.verifier.accept({...proof}),false);
  assert.equal(a.verifier.accept(proof),false);
  const fresh=a.verifier.proof();
  assert.ok(a.verifier.accept(fresh));
  a.caller.consent("handoff");
  assert.equal(a.owner.handoffReady(),true);
  assert.equal(a.verifier.accept(fresh),false);
  blocked(a);
});
test("issuing a new proof supersedes an old proof and attempts are capped for the session",()=>{
  const {caller,verifier}=review();
  caller.consent("verify");
  const old=verifier.proof();
  const fresh=verifier.proof();
  assert.notEqual(old,fresh);
  assert.equal(verifier.accept(old),false);
  assert.equal(verifier.accept(fresh),false);
  assert.ok(verifier.proof());
  caller.say("review");
  caller.consent("verify");
  assert.equal(verifier.proof(),null);
});
test("verification withdrawal limits the next review and kills outstanding evidence",()=>{
  const s=ready();
  s.caller.revoke("verify");
  blocked(s);
  assert.equal(s.owner.review().evidence,"Unverified");
  s.caller.consent("verify");
  const pending=s.verifier.proof();
  s.caller.revoke("verify");
  s.caller.consent("verify");
  assert.equal(s.verifier.accept(pending),false);
});
test("a correction requires new scope grants and fresh verification",()=>{
  const s=ready();
  s.caller.say("correct");
  s.caller.say("review");
  blocked(s);
  assert.equal(s.owner.review(),null);
  s.caller.consent("review");
  assert.equal(s.owner.review().callerStatement,"Team game · 31 guests");
  assert.equal(s.owner.review().evidence,"Unverified");
});
test("event and consultation remain distinct, no booking is possible",()=>{
  const s=ready();
  for (const key of ["event","planning","consultation","review"]) s.caller.say(key);
  s.caller.consent("review");
  assert.match(s.owner.review().callerStatement,
    /Event .*2027-02-11 .*13:00 .*New_York.*Planning call .*2027-01-11 .*11:00 .*Los_Angeles/);
  assert.equal(s.owner.review().booking,false);
  blocked(s);
});
for(const key of ["withdraw","decline","human","urgent","private","uncertain","__proto__",["optIn"],{verified:true}]) {
  test("fail closed for "+JSON.stringify(key),()=>{
    const s=ready();
    assert.equal(s.caller.say(key),"closed");
    cleared(s);
  });
}
test("owner close permanently ends all reads for this session alone",()=>{
  const a=ready(), b=ready();
  a.owner.close();
  cleared(a);
  assert.ok(b.owner.review());
  assert.ok(b.owner.handoffReady());
});
test("proof expires from issuance, grants expire on read, and the call expires independently",()=>{
  let time=0;
  const now=()=>time;
  const a=ready({now}), b=review("customer",[],{now});
  b.caller.consent("verify");
  const proof=b.verifier.proof();
  time=59_999;
  assert.ok(a.owner.handoffReady());
  time++;
  assert.equal(b.verifier.accept(proof),false);
  blocked(a);
  assert.equal(a.owner.review().evidence,"Unverified");
  assert.ok(verify(a));
  blocked(a);
  time=300_000;
  cleared(a);
  cleared(b);
});
for (const bad of [-1,NaN,Infinity,4.5,"0",null,Number.MAX_SAFE_INTEGER]) {
  test("an invalid clock closes the session for "+String(bad),()=>{
    let stamp=100;
    const s=ready({now:()=>stamp});
    stamp=bad;
    cleared(s);
  });
}
test("a clock fault cannot cause stale access",()=>{
  let healthy=true;
  const s=ready({now:()=>{if(healthy)return 0;throw Error("clock unavailable");}});
  healthy=false;
  cleared(s);
});

test("consultation eligibility binds a fresh grant to the exact latest planning preference",()=>{
  const slot = {date:"2027-01-11",time:"11:00",zone:"America/Los_Angeles"};
  const s=ready();
  const matches=s.owner.consultationMatches;
  assert.equal(matches(slot),false);
  for(const key of ["event","planning","consultation","review"]) s.caller.say(key);
  assert.ok(verify(s));
  s.caller.consent("handoff");
  assert.equal(matches(slot),false);
  s.caller.consent("consultation");
  assert.ok(matches(slot));
  for(const malformed of [null,[],{},Object.create(slot),{...slot,time:"11:01"},
    {...slot,zone:"UTC"},{...slot,date:"2027-02-11"},{...slot,get time(){throw Error();}}]) {
    assert.equal(matches(malformed),false);
  }
  s.caller.revoke("consultation");
  assert.equal(matches(slot),false);
  s.caller.consent("consultation");
  assert.ok(matches(slot));
  s.caller.say("decline");
  s.caller.consent("consultation");
  s.caller.consent("handoff");
  assert.equal(matches(slot),false);
  blocked(s);
});
