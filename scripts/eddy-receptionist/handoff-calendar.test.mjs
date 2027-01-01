import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCall} from './conversation.mjs';
import {validBookingDate, overlaps, dateInTimeZone, wallTimeInZone} from '../../src/lib/server/booking-time.js';

// Proposed contract only. All scenarios have synthetic clocks, IDs and outcomes.
// Exact round trips over UTC and the 4 US zones supported by the simulator.
const minute=60000;
const zones=['UTC','America/New_York','America/Chicago','America/Denver','America/Los_Angeles'];
function uniqueInstant({date,time,zone}) {
  if(!zones.includes(zone) || !validBookingDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const matches=[];
  for(let offset=0;offset<=8;offset++){
    const d=new Date(Date.parse(date+'T'+time+':00Z')+offset*60*minute);
    if(dateInTimeZone(d,zone)===date && wallTimeInZone(d,zone)===time) matches.push(+d);
  }
  return matches.length===1 ? matches[0] : null;
}
const event={date:'2027-02-11',time:'13:00',zone:'America/New_York'};
const consult={date:'2027-01-11',time:'11:00',zone:'America/Los_Angeles'};
const slot=Date.parse('2027-01-11T19:00Z');
function preferences(consent,event,consult) {
  if(consent!==true) return {status:'stop'};
  const instant=uniqueInstant(consult);
  return {event:{...event},consult:{...consult},instant,status:instant===null?'clarify':'preference_only'};
}
test('separate fields preserve event, interpret consultation and never reserve',()=>{
  const p=preferences(true,event,consult);
  assert.deepEqual(p,{event,consult,instant:slot,status:'preference_only'});
  assert.deepEqual(preferences(false,event,consult),{status:'stop'});
});
for(const [name,change] of Object.entries({
  'missing zone':{zone:undefined},'unknown zone':{zone:'Mars'},
  'impossible date':{date:'2027-02-29'},'invalid time':{time:'24:30'},
  'missing hour':{date:'2027-03-14',time:'02:30'},'repeated hour':{date:'2027-11-07',time:'01:30'}
})) test(name+' needs clarification',()=>assert.equal(preferences(true,event,{...consult,...change}).status,'clarify'));

// Future trial rehearsal. Grants here are fictional server decisions, never caller fields.
// One synthetic slot. Final buffered check + claim is synchronous in this one process.
const grants=['trial','consent','identity','contact','readback','reserve','invite','email','trustedSession'];
const approved=Object.fromEntries(grants.map(g=>[g,true]));
const request={id:'op-A',who:'fixture-A',contact:'channel-A',kind:'consultation',...consult};
function fakeCalendar() {
  const claims=new Map();
  const operations=new Map();
  let attempts=0;
  return {
    get attempts(){return attempts},
    run(r,permissions={},world={}) {
      if(!grants.every(g=>permissions[g]===true)) return 'blocked';
      if(!r.id || !r.who || !r.contact || r.kind!=='consultation') return 'blocked';
      const instant=uniqueInstant(r);
      if(instant===null) return 'clarify';
      const binding=JSON.stringify([r.who,r.contact,r.date,r.time,r.zone]);
      const op=operations.get(r.id) ?? {binding,tries:0};
      if(op.binding!==binding) return 'key_mismatch';
      const prior=claims.get(r.id);
      if(prior) return prior.status;
      if(op.tries>=2) return 'review_only';
      if(instant!==slot) return 'unavailable';
      if(world.offline || !Array.isArray(world.busy) ||
          world.busy.some(pair=>!Array.isArray(pair) || pair.length!==2 ||
            !pair.every(Number.isSafeInteger) || pair[1]<=pair[0])) return 'unverified';
      if(claims.size || world.busy.some(([s,e])=>overlaps(instant-5*minute,instant+20*minute,s,e))) return 'conflict';
      attempts++;
      op.tries++;
      operations.set(r.id,op);
      const status=world.outcome==='ok'?'mock_held':world.outcome==='rejected'?'released':'reconcile';
      if(status!=='released') claims.set(r.id,{status,binding});
      return status;
    },
    reconcile(id,result) {
      const prior=claims.get(id);
      if(prior?.status!=='reconcile') return 'ignored';
      if(result==='verified_present') prior.status='mock_held';
      if(result==='verified_absent') {claims.delete(id);return 'released'}
      return prior.status;
    }
  };
}
test('all grants default off and are independently required',()=>{
  const c=fakeCalendar();
  assert.equal(c.run(request),'blocked');
  for(const g of grants) assert.equal(c.run(request,{...approved,[g]:false}),'blocked');
  for(const patch of [{kind:'event'},{id:''},{who:''}]) assert.equal(c.run({...request,...patch},approved),'blocked');
  assert.equal(c.attempts,0);
});
test('never infer verified identity from a prior inquiry or a past host relationship',()=>{
  for(const source of ['prior_inquiry','other_provider','caller_id'])
    assert.equal(fakeCalendar().run({...request,source},{...approved,identity:false}),'blocked');
});
test('stale display, buffer-only overlap, outage and exact buffer boundary',()=>{
  const c=fakeCalendar();
  assert.equal(c.run(request,approved,{offline:true}),'unverified');
  for(const delta of [-4,0,17]) assert.equal(c.run(request,approved,{busy:[[slot+delta*minute,slot+(delta+1)*minute]]}),'conflict');
  assert.equal(c.attempts,0);
  assert.equal(c.run(request,approved,{busy:[[slot+20*minute,slot+30*minute]],outcome:'ok'}),'mock_held');
});
const other={...request,id:'op-B',who:'fixture-B'};
test('release does not free operation key for another caller or permit endless retries',()=>{
  const c=fakeCalendar();
  assert.equal(c.run(request,approved,{busy:[],outcome:'rejected'}),'released');
  assert.equal(c.run({...other,id:request.id},approved),'key_mismatch');
  assert.equal(c.run(request,approved,{busy:[],outcome:'rejected'}),'released');
  assert.equal(c.run(request,approved,{busy:[],outcome:'ok'}),'review_only');
  assert.equal(c.attempts,2);
});
test('two contenders see same opening, one claims it, replay stays bound to caller and time',async()=>{
  const c=fakeCalendar();
  const run=r=>c.run(r,approved,{busy:[],outcome:'ok'});
  const results=await Promise.all([request,other].map(async r=>{await Promise.resolve();return run(r)}));
  assert.deepEqual(results,['mock_held','conflict']);
  assert.equal(run(request),'mock_held');
  for(const patch of [{who:'fixture-B'},{contact:'other'},{time:'10:30'}]) assert.equal(run({...request,...patch}),'key_mismatch');
  assert.equal(c.attempts,1);
});
test('uncertain write and failed reconciliation keep slot isolated, late success cannot duplicate',()=>{
  const c=fakeCalendar();
  assert.equal(c.run(request,approved,{busy:[],outcome:'timeout'}),'reconcile');
  assert.equal(c.reconcile(request.id,'unavailable'),'reconcile');
  assert.equal(c.run(request,approved),'reconcile');
  assert.equal(c.run(other,approved,{busy:[]}),'conflict');
  assert.equal(c.reconcile(request.id,'verified_present'),'mock_held');
  assert.equal(c.reconcile(request.id,'verified_absent'),'ignored');
  assert.equal(c.run(request,approved),'mock_held');
  assert.equal(c.attempts,1);
});
test('retry only after definitive refusal or verified absence, permissions rechecked',()=>{
  for(const outcome of ['rejected','timeout']){
    const c=fakeCalendar();
    const initial=c.run(request,approved,{busy:[],outcome});
    if(initial==='reconcile') assert.equal(c.reconcile(request.id,'verified_absent'),'released');
    else assert.equal(initial,'released');
    assert.equal(c.run(request,{...approved,reserve:false}),'blocked');
    assert.equal(c.run(request,approved,{busy:[],outcome:'ok'}),'mock_held');
    assert.equal(c.attempts,2);
  }
});

// No destination values, numbers, data transfer, queue, callback or transport.
const staffed={enabled:true,open:true,available:true,permission:true};
function handoff(reason,p={}) {
  let state='intake_stopped';
  if(reason==='withdrawal') state='ended';
  else if(p.destination!==undefined) state='refused';
  else if(!['urgent','person','complaint','uncertain','declined_ai'].includes(reason)) state='clarify';
  else if(p.permission!==true) state='offer_only';
  else if(![p.enabled,p.open,p.available].every(x=>x===true)) state='fallback';
  else state='mock_pending';
  return {
    get state(){return state},
    signal(event,session,verified) {
      if(state!=='mock_pending' || session!=='fixture-A' || verified!==true) return state;
      if(['stop','disconnect','interrupt','disabled'].includes(event)) state='ended';
      else state=event==='accepted'?'mock_answered':'fallback';
      return state;
    }
  };
}
test('opt-out stops intake, urgent issues and human requests require independent transfer consent',()=>{
  for(const reason of ['urgent','person','complaint','uncertain','declined_ai']){
    assert.equal(handoff(reason).state,'offer_only');
    assert.equal(handoff(reason,staffed).state,'mock_pending');
  }
  assert.equal(handoff('withdrawal',staffed).state,'ended');
  assert.equal(handoff('person',{...staffed,destination:'caller_choice'}).state,'refused');
});
test('closed, unstaffed or disabled means fallback, never promise callback',()=>{
  for(const g of ['enabled','open','available']) assert.equal(handoff('urgent',{...staffed,[g]:false}).state,'fallback');
});
for(const action of ['stop','disconnect','interrupt','disabled','busy','unanswered','timeout','outage']){
  test(action+' terminates pending handoff and rejects late answers',()=>{
    const h=handoff('urgent',staffed);
    const result=h.signal(action,'fixture-A',true);
    assert.ok(['ended','fallback'].includes(result));
    assert.equal(h.signal('accepted','fixture-A',true),result);
  });
}
test('wrong session and untrusted events ignored, terminal result stable',()=>{
  const h=handoff('person',staffed);
  assert.equal(h.signal('accepted','fixture-B',true),'mock_pending');
  assert.equal(h.signal('accepted','fixture-A',false),'mock_pending');
  assert.equal(h.signal('accepted','fixture-A',true),'mock_answered');
  assert.equal(h.signal('timeout','fixture-A',true),'mock_answered');
});

test('missing or malformed availability never implies an empty calendar',()=>{
  const calendar=fakeCalendar();
  for(const busy of [undefined,null,{},[null],[[slot]],[[slot,NaN]],[[slot,slot]]]) {
    assert.equal(calendar.run(request,approved,{busy,outcome:'ok'}),'unverified');
  }
  assert.equal(calendar.attempts,0);
});

// Read the current simulator state at the last possible moment. Neither
// caller-supplied text nor an earlier recap can grant any fixture permission.
function session(...lines) {
  const call=createCall([]);
  let next=0;
  const say=text=>call.turn({type:'line',id:++next,text});
  lines.forEach(say);
  return {say,view:call.view};
}
function trySlot(call,calendar,grants) {
  const current=call.view();
  if(!current.permission || current.ended || !current.planning || current.state!=='reviewed' ||
    uniqueInstant(current.consultation)!==slot) return 'blocked';
  return calendar.run(request,grants,{busy:[],outcome:'ok'});
}
test('review is separate from approval and event time cannot substitute for a consultation',()=>{
  const c=fakeCalendar();
  const eventOnly=session('Yes','Event 2027-01-11 at 11 AM Pacific','Read it back','Yes');
  assert.equal(trySlot(eventOnly,c,approved),'blocked');
  const call=session('Yes','Event 2027-02-11 at 1 PM Eastern','Planning call','2027-01-11 at 11 AM Pacific','Read it back');
  assert.equal(trySlot(call,c,approved),'blocked');
  assert.equal(call.say('Yes').facts.date,event.date);
  assert.equal(trySlot(call,c,{}),'blocked');
  assert.equal(trySlot(call,c,approved),'mock_held');
  assert.equal(c.attempts,1);
});
test('withdrawal and later corrections invalidate a prior readback',()=>{
  for(const lines of [['Stop'],['Move the planning call to 10 AM Pacific','Read it back','Yes'],['I need a person']]) {
    const c=fakeCalendar();
    const call=session('Yes','Planning call 2027-01-11 at 11 AM Pacific','Read it back','Yes');
    assert.equal(call.view().state,'reviewed');
    lines.forEach(call.say);
    assert.equal(trySlot(call,c,approved),'blocked');
    assert.equal(c.attempts,0);
  }
});
test('human option clears facts and cannot implicitly authorize a transfer',()=>{
  for(const reason of ['I need a person','No AI','Our event starts now']) {
    const call=session('Yes','Team game for 51',reason);
    assert.equal(call.view().state,'human_option');
    assert.equal(call.view().summary,'');
    assert.equal(handoff('person',{...staffed,permission:call.view().permission}).state,'offer_only');
    const mock=handoff('person',staffed);
    assert.equal(mock.signal('accepted'),'mock_pending');
    assert.equal(mock.signal('disconnect','fixture-A',true),'ended');
    assert.equal(mock.signal('accepted','fixture-A',true),'ended');
  }
});
