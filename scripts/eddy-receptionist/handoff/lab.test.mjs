import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVerificationLab } from '../verification/lab.mjs';
import { createCall } from '../conversation.mjs';
import { createHandoffLab, consultationInstant } from './lab.mjs';

const slot = Date.UTC(2027,0,11,19);
const minute = 60_000;
const consult = 'Planning call 2027-01-11 at 11 am Pacific';
function call(...lines) {
  const fixture=createCall([]);
  let next=0;
  const say=text=>fixture.turn({id:++next,type:'line',text});
  lines.forEach(say);
  return {...fixture,say};
}
function reviewed(line=consult) {
  return call('Yes',line,'Read it back','Yes');
}
function verified(keys=['planning','consultation','review','confirm'],scope='consultation') {
  const ports=createVerificationLab({now:()=>0}).open('customer');
  const {caller,owner,verifier}=ports;
  for(const key of ['optIn','request',...keys]) caller.say(key);
  caller.consent('verify');
  verifier.accept(verifier.proof());
  caller.consent(scope);
  const link=owner.connect(scope);
  return {...ports,link};
}
function session(lab,keys) {
  const {owner,link}=verified(keys);
  return lab.open(link,owner);
}
function ready(outcome='ok') {
  const lab=createHandoffLab();
  const {owner,link,caller}=verified();
  const s=lab.open(link,owner);
  lab.calendar([],outcome);
  const ticket=lab.approve(s);
  assert.ok(ticket);
  return {lab,s,ticket,owner,caller};
}

test('ambiguous, missing and impossible wall times have no instant',()=>{
  const p={date:'2027-01-11',time:'11:00',zone:'America/Los_Angeles'};
  assert.equal(consultationInstant(p),slot);
  for (const patch of [{date:'2027-03-14',time:'02:30'},{date:'2027-11-07',time:'01:30'},
    {time:'12:99'},{zone:'Tokyo'},{date:'2027-02-29'}, {zone:null}])
    assert.equal(consultationInstant({...p,...patch}),null);
});

test('defaults off, no owner or implicit consent, no appointment from event recap',()=>{
  const lab=createHandoffLab();
  const {owner:p,link:c}=verified();
  const s=lab.open(c,p);
  assert.equal(lab.open(c),null);
  assert.equal(lab.open(reviewed(),p),null);
  assert.equal(lab.availability(s),'unverified');
  lab.calendar([],'ok');
  for (const fixture of [reviewed('Event 2027-01-11 at 11 am Pacific'),call('Yes',consult,'Read it back'),
    reviewed('Planning call 2027-01-11 at 10 am Pacific')]) {
    assert.equal(lab.approve(lab.open(fixture,p)),null);
  }
  assert.equal(lab.approve(lab.open(reviewed())),null);
  assert.equal(lab.claim(s,{}),'blocked');
  assert.equal(lab.attempts,0);
});

test('permission loss, stop and schedule corrections invalidate tickets before dispatch',()=>{
  const changes=[
    x=>x.owner.close(),
    x=>x.caller.revoke('verify'),
    x=>x.caller.revoke('consultation'),
    x=>{ x.caller.revoke('consultation'); x.caller.consent('consultation'); },
    x=>x.caller.say('withdraw'),
    x=>{ x.caller.say('noon'); x.caller.say('review'); x.caller.say('confirm'); },
    x=>x.lab.stop(x.s),
    x=>x.lab.advance(minute),
  ];
  for (const alter of changes) {
    const x=ready();
    alter(x);
    assert.equal(x.lab.claim(x.s,x.ticket),'blocked');
    assert.equal(x.lab.attempts,0);
  }
});

test('recheck malformed or stale availability and buffer-only conflicts before claiming',()=>{
  const {lab,s,ticket}=ready();
  for (const busy of [null,{},[null],[[1]],[[1,1]],[[0,NaN]],Array(1)]) {
    lab.calendar(busy,'ok');
    assert.equal(lab.claim(s,ticket),'unverified');
  }
  lab.calendar([],'invalid');
  assert.equal(lab.claim(s,ticket),'unverified');
  for (const delta of [-5,0,19]) {
    lab.calendar([[slot+delta*minute,slot+(delta+1)*minute]],'ok');
    assert.equal(lab.claim(s,ticket),'conflict');
  }
  assert.equal(lab.attempts,0);
  lab.calendar([[slot-6*minute,slot-5*minute],[slot+20*minute,slot+24*minute]],'ok');
  assert.equal(lab.claim(s,ticket),'mock_held');
});

test('competing sessions recheck one slot, independent slots remain available',async()=>{
  const {lab,s,ticket}=ready();
  const b=session(lab);
  const bTicket=lab.approve(b);
  assert.equal(lab.claim(b,ticket),'blocked');
  const claims=[[s,ticket],[b,bTicket]].map(async ([session,key])=>{
    await Promise.resolve();
    return lab.claim(session,key);
  });
  assert.deepEqual(await Promise.all(claims),['mock_held','conflict']);
  assert.equal(lab.claim(s,ticket),'mock_held');
  assert.equal(lab.approve(s),null);
  assert.equal(lab.attempts,1);
  const other=session(lab,['planning','noon','review','confirm']);
  assert.equal(lab.claim(other,lab.approve(other)),'mock_held');
});

for(const outcome of ['lost_request','lost_reply']) test(outcome+' reconciles from the fixture ledger across coordinator restart',()=>{
  const {lab,s,ticket}=ready(outcome);
  assert.equal(lab.claim(s,ticket),'reconcile');
  assert.equal(lab.claim(s,ticket),'reconcile');
  assert.equal(lab.approve(s),null);
  const next=lab.restart();
  assert.equal(lab.restart(),null);
  assert.equal(lab.claim(s,ticket),'blocked');
  assert.equal(lab.reconcile(ticket),'ignored');
  assert.equal(next.reconcile({}),'ignored');
  assert.equal(next.reconcile(ticket),'reconcile');
  next.calendar([],'ok');
  const b=session(next);
  assert.equal(next.availability(b),'conflict');
  assert.equal(next.reconcile(ticket),outcome==='lost_reply'?'mock_held':'released');
  assert.equal(next.availability(b),outcome==='lost_reply'?'conflict':'available');
  assert.equal(next.attempts,1);
});

test('refusal consumes approval, one explicit retry at most and no automatic replay',()=>{
  const {lab,s,ticket}=ready('rejected');
  assert.equal(lab.claim(s,ticket),'released');
  assert.equal(lab.claim(s,ticket),'released');
  assert.equal(lab.attempts,1);
  const again=lab.approve(s);
  assert.equal(lab.claim(s,ticket),'blocked');
  assert.equal(lab.claim(s,again),'released');
  assert.equal(lab.approve(s),null);
  assert.equal(lab.attempts,2);
});

function offered(reason='person') {
  const lab=createHandoffLab();
  const {owner,link,caller}=verified(['review'],'handoff');
  lab.staffing({desk:true,support:true});
  const s=reason==='customer' ? lab.open(link,owner) : lab.open(call('Yes','Team game for 45','I need a person'));
  const result=lab.transfer(s,reason,true);
  return {lab,s,caller,...result};
}

test('explicit separate consent, approved fictional routes only, anonymous help after AI refusal',()=>{
  const lab=createHandoffLab();
  const s=lab.open(call('No AI'));
  lab.staffing({desk:true});
  assert.equal(lab.transfer(s,'person',false).status,'offer_only');
  assert.equal(lab.transfer(s,'person','yes').status,'offer_only');
  assert.equal(lab.transfer(s,'customer',true).status,'blocked');
  assert.equal(lab.transfer(s,'person',true,'incoming number').status,'blocked');
  assert.equal(lab.transfer(s,'other',true).status,'blocked');
  const result=lab.transfer(s,'declined_ai',true);
  assert.deepEqual(Object.keys(result).sort(),['route','status','ticket']);
  assert.equal(result.route,'desk');
  assert.equal(result.status,'mock_pending');
  assert.equal(lab.transfer(s,'person',true).status,'blocked');
  assert.equal(lab.signal(s,result.ticket,'accepted'),'mock_answered');
  assert.equal(lab.signal(s,result.ticket,'accepted'),'ignored');
});

test('urgent issues never go to general desk, no after-hours or disabled queue promise',()=>{
  assert.equal(offered('urgent').route,'support');
  for(const afterHours of [false,true]) {
    const lab=createHandoffLab();
    lab.staffing({desk:true,support:afterHours});
    if (afterHours) lab.advance(7*60*minute);
    const s=lab.open(call('Our event starts now'));
    assert.deepEqual(lab.transfer(s,'urgent',true),{status:'urgent_fallback'});
  }
});

for (const event of ['disconnect','disabled','stop','interrupt','busy','unanswered','outage','timeout']) {
  test(event+' invalidates pending transfer and late acceptance',()=>{
    const {lab,s,ticket}=offered();
    assert.equal(lab.signal(s,{},'accepted'),'ignored');
    assert.equal(lab.signal({},ticket,'accepted'),'ignored');
    assert.ok(['fallback','ended'].includes(lab.signal(s,ticket,event)));
    assert.equal(lab.signal(s,ticket,'accepted'),'ignored');
  });
}

test('fresh permission, time window, route staffing and server generation checked on answer',()=>{
  for(const alter of [
    x=>x.lab.advance(30_000),
    x=>x.lab.stop(x.s),
    x=>x.lab.staffing({}),
    x=>{ x.lab.staffing({}); x.lab.staffing({desk:true}); },
    x=>x.caller.revoke('handoff'),
    x=>{x.caller.revoke('handoff');x.caller.consent('handoff');},
    x=>x.lab.restart(),
  ]) {
    const x=offered('customer');
    assert.equal(x.status,'mock_pending');
    alter(x);
    assert.notEqual(x.lab.signal(x.s,x.ticket,'accepted'),'mock_answered');
  }
});

test('identical preferences never let a second account or a copied owner impersonate the first',()=>{
  const lab=createHandoffLab();
  const a=verified(), b=verified();
  assert.ok(a.link && b.link);
  for(const forged of [b.owner,{...a.owner},{consultationReady:()=>true,consultationMatches:()=>true}]) {
    assert.equal(lab.open(a.link,forged),null);
    assert.equal(lab.open(reviewed(),forged),null);
  }
  assert.equal(lab.open({...a.link},a.owner),null);
  const s=lab.open(a.link,a.owner);
  assert.ok(s);
  assert.equal(lab.open(a.link,a.owner),null);
  assert.equal(createHandoffLab().open(a.link,a.owner),null);
  assert.equal(a.owner.connect('consultation'),null);
  assert.equal(lab.transfer(s,'customer',true).status,'blocked');
  assert.equal(lab.attempts,0);
});

test('unconfirmed, incomplete and revoked preferences cannot produce a connection',()=>{
  for(const keys of [['review','confirm'],['event','review','confirm'],
    ['planning','consultation','review'],['planning','review','confirm']]) {
    assert.equal(verified(keys).link,null);
  }
  const a=verified();
  a.caller.revoke('consultation');
  a.caller.consent('consultation');
  const lab=createHandoffLab();
  assert.equal(lab.open(a.link,a.owner),null);
  assert.ok(lab.open(a.owner.connect('consultation'),a.owner));
});

test('availability expires independently of an approval',()=>{
  const {lab,s,ticket}=ready();
  lab.advance(30_000);
  assert.equal(lab.claim(s,ticket),'unverified');
  assert.equal(lab.attempts,0);
  lab.calendar([],'ok');
  assert.equal(lab.claim(s,ticket),'mock_held');
});

for(const outcome of ['lost_request','lost_reply']) {
  test(outcome+' survives loss of volatile tickets, prevents replay, and requires a definitive lookup',()=>{
    const {lab,s,ticket}=ready(outcome);
    const second=session(lab);
    const other=lab.approve(second);
    assert.equal(lab.claim(s,ticket),'reconcile');
    const next=lab.crash();
    assert.equal(lab.claim(second,other),'blocked');
    assert.equal(next.claim(second,other),'blocked');
    assert.equal(next.reconcile(ticket),'ignored');
    assert.equal(next.recover().reconcile,1);
    next.calendar([],'lost_request');
    assert.equal(next.recover().reconcile,1);
    const waiting=session(next);
    assert.equal(next.availability(waiting),'conflict');
    next.calendar([],'ok');
    next.advance(30_000);
    assert.equal(next.recover().reconcile,1);
    next.calendar([],'ok');
    const expected=outcome==='lost_reply'?'mock_held':'released';
    assert.equal(next.recover()[expected],1);
    assert.equal(next.recover()[expected],1);
    assert.equal(next.availability(waiting),outcome==='lost_reply'?'conflict':'available');
    assert.equal(next.attempts,1);
    assert.equal(next.crash().recover()[expected],1);
  });
}

for(const reason of ['person','customer','urgent']) {
  test(reason+' unanswered transfer falls back without requiring a provider callback',()=>{
    const {lab,s,ticket}=offered(reason);
    assert.equal(lab.poll(s,{}),'ignored');
    lab.advance(29_999);
    assert.equal(lab.poll(s,ticket),'mock_pending');
    lab.advance(1);
    assert.equal(lab.poll(s,ticket),reason==='urgent'?'urgent_fallback':'fallback');
    assert.equal(lab.signal(s,ticket,'accepted'),'ignored');
    assert.equal(lab.poll(s,ticket),'ignored');
  });
}

test('revocation or crash cannot leave an answerable ticket',()=>{
  const a=offered('customer');
  a.caller.revoke('handoff');
  assert.equal(a.lab.poll(a.s,a.ticket),'ended');
  assert.equal(a.lab.signal(a.s,a.ticket,'accepted'),'ignored');
  const b=offered('urgent');
  const replacement=b.lab.crash();
  assert.equal(b.lab.signal(b.s,b.ticket,'accepted'),'ignored');
  assert.equal(replacement.signal(b.s,b.ticket,'accepted'),'ignored');
});
