import {test} from "node:test";
import assert from "node:assert/strict";
import {createCall} from "./conversation.mjs";
import {createVerificationLab} from "./verification/lab.mjs";
import {createHandoffLab} from "./handoff/lab.mjs";

// One operator drives paired fictional views. No caller can supply an owner,
// a destination, a schedule or a verification response through this driver.
function session(lab,fixture,kind="consultation",time="11",clock=()=>0) {
  const proof=createVerificationLab({now:clock}).open(fixture);
  const {caller,verifier,owner}=proof;
  for(const key of ["optIn","request","event","planning","consultation","review"]) caller.say(key);
  caller.consent("verify");
  verifier.accept(verifier.proof());
  caller.consent(kind);
  const voice=createCall([]);
  const turns=kind==="consultation"
    ? ["Yes","Event 2027-02-11 at 1 PM Eastern","Planning call","2027-01-11 at "+time+(time==="12"?" PM Pacific":" AM Pacific"),"Read it back","Yes"]
    : ["Yes","I need a person"];
  turns.forEach((text,i)=>voice.turn({type:"line",text,id:i+1}));
  return {...proof,connection:lab.open(voice,owner)};
}
test("identity alone never creates a hold, invitation or permission to display a recap",()=>{
  const lab=createHandoffLab();
  lab.calendar([],"ok");
  const {connection,owner,caller}=session(lab,"customer");
  assert.equal(owner.review(),null);
  assert.equal(lab.attempts,0);
  assert.equal(lab.claim(connection,null),"blocked");
  caller.consent("review");
  const summary=owner.review();
  assert.equal(summary.booking,false);
  assert.equal(summary.deal,false);
  assert.equal(summary.outreach,false);
  const ticket=lab.approve(connection);
  assert.ok(ticket);
  assert.equal(lab.claim(connection,ticket),"mock_held");
  assert.equal(lab.claim(connection,ticket),"mock_held");
  assert.equal(lab.attempts,1);
  owner.close();
});
for(const source of ["new","warm","previous","participant","shared","namesake","otherTenant","suppressed"]){
  test(source+" evidence cannot authorize a customer transfer or calendar hold",()=>{
    const lab=createHandoffLab();lab.calendar([],"ok");lab.staffing({desk:true});
    assert.equal(lab.approve(session(lab,source).connection),null);
    assert.equal(lab.transfer(session(lab,source,"handoff").connection,"customer",true).status,"blocked");
    assert.equal(lab.attempts,0);
  });
}
test("two available slots are not interchangeable",()=>{
  const lab=createHandoffLab();lab.calendar([],"ok");
  const {connection}=session(lab,"customer","consultation","12");
  assert.equal(lab.approve(connection),null);
});
for(const reason of ["withdraw","decline","expiry","correct"]){
  test(reason+" invalidates a pending approval and a late transfer",()=>{
    let now=0;
    const lab=createHandoffLab();lab.calendar([],"ok");lab.staffing({desk:true});
    const a=session(lab,"customer","consultation","11",()=>now);
    const b=session(lab,"customer","handoff","11",()=>now);
    const approval=lab.approve(a.connection);
    const transfer=lab.transfer(b.connection,"customer",true);
    assert.ok(approval);
    assert.equal(transfer.status,"mock_pending");
    if(reason==="expiry")now=60000;
    else {a.caller.say(reason);b.caller.say(reason);}
    assert.equal(lab.claim(a.connection,approval),"blocked");
    assert.equal(lab.attempts,0);
    assert.equal(lab.signal(b.connection,transfer.ticket,"accepted"),"ended");
  });
}
test("an uncertain result is reconciled before the next caller can compete",()=>{
  const lab=createHandoffLab(); lab.calendar([],"lost_reply");
  const first=session(lab,"customer"),second=session(lab,"customer");
  const ticket=lab.approve(first.connection),other=lab.approve(second.connection);
  assert.equal(lab.claim(second.connection,ticket),"blocked");
  assert.equal(lab.claim(first.connection,ticket),"reconcile");
  assert.equal(lab.claim(second.connection,other),"conflict");
  const restored=lab.restart();
  assert.equal(restored.reconcile(ticket),"reconcile");
  restored.calendar([],"ok");
  assert.equal(restored.reconcile(ticket),"mock_held");
  assert.equal(restored.attempts,1);
});
