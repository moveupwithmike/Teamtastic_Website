// Fictional fixtures only. No destinations, caller fields, provider clients or callbacks.
import { takeConnection } from "../verification/lab.mjs";
import { validBookingDate, overlaps, dateInTimeZone, wallTimeInZone } from '../../../src/lib/server/booking-time.js';

const minute = 60_000;
const zones = ['UTC','America/New_York','America/Chicago','America/Denver','America/Los_Angeles'];
const openings = [19,20].map(hour => Date.UTC(2027,0,11,hour));
const token = () => Object.freeze(Object.create(null));

export function consultationInstant(schedule) {
  const {date,time,zone} = schedule ?? {};
  if (typeof date !== 'string' || !validBookingDate(date) || !zones.includes(zone) ||
      typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const matches = [];
  // Round-trip all possible offsets for these five zones, including clock changes.
  for (let offset=0; offset<=8; offset++) {
    const instant = Date.parse(date+'T'+time+':00Z') + offset*60*minute;
    if (dateInTimeZone(instant,zone)===date && wallTimeInZone(instant,zone)===time) matches.push(instant);
  }
  return matches.length===1 ? matches[0] : null;
}

function staffed(now) {
  const local = new Date(now);
  return local.getUTCDay()>=1 && local.getUTCDay()<=5 && local.getUTCHours()>=14 && local.getUTCHours()<22;
}

function validBusy(busy) {
  return Array.isArray(busy) && busy.length<=100 && Array.from(busy).every(pair =>
    Array.isArray(pair) && pair.length===2 && pair.every(Number.isSafeInteger) && pair[1]>pair[0]);
}

export function createHandoffLab() {
  // Shared stores model the calendar provider and a private journal across
  // coordinator restarts. Nothing survives process exit.
  let journal = new Map();
  const provider = new Set();
  const bound = new WeakSet();
  let now = Date.UTC(2027,0,8,15);
  let generation = 0;
  let attempts = 0;
  let busy = null, calendarUntil = 0;
  let response = null;
  let desk = false;
  let support = false;
  const interruption = {desk:0,support:0};

  function coordinator() {
    const version = ++generation;
    const current = () => version===generation;
    const sessions = new WeakMap();

    function open(call,owner) {
      if (arguments.length>2 || !current() || !call || bound.has(call)) return null;
      // Anonymous help cannot acquire customer or calendar permissions.
      const read = owner === undefined ? null : takeConnection(call,owner);
      if (!read && (owner !== undefined || typeof call.view !== 'function')) return null;
      bound.add(call);
      const session = token();
      sessions.set(session,{call:read ? null : call,read,expires:now+5*minute,stopped:false});
      return session;
    }

    function planning(session) {
      const s = sessions.get(session);
      if (!current() || !s || s.stopped || now>=s.expires || s.transfer) return null;
      const v = s.read?.();
      if (v?.scope!=='consultation') return null;
      const slot = consultationInstant(v.consultation);
      if (!openings.includes(slot) || slot<=now) return null;
      return {slot,turns:v.turns};
    }

    function checkSlot(slot) {
      if (busy===null || now>=calendarUntil) return 'unverified';
      const start = slot - 5*minute;
      const end = slot + 20*minute;
      if (busy.some(([a,b])=>overlaps(start,end,a,b))) return 'conflict';
      for (const row of journal.values()) {
        if (row.state!=='released' && overlaps(start,end,row.slot-5*minute,row.slot+20*minute)) return 'conflict';
      }
      return 'available';
    }

    function availability(session) {
      const plan = planning(session);
      return plan ? checkSlot(plan.slot) : 'blocked';
    }

    // Only the fictional operator calls approve. Nothing the caller says
    // can mint the in-memory ticket or authorize a provider action.
    function approve(session) {
      const plan = planning(session);
      if (!plan) return null;
      const s = sessions.get(session);
      if (s.approval) {
        const row = journal.get(s.approval.ticket);
        if (row && (row.state!=='released' || row.tries>=2)) return null;
      }
      if (checkSlot(plan.slot)!=='available') return null;
      s.approval = {...plan,ticket:token(),expires:now+minute,tries:s.approval?.tries ?? 0};
      return s.approval.ticket;
    }

    function claim(session,ticket) {
      const plan = planning(session);
      const a = sessions.get(session)?.approval;
      if (!plan || !a || ticket!==a.ticket || a.slot!==plan.slot ||
          a.turns!==plan.turns || now>=a.expires) return 'blocked';
      const previous = journal.get(ticket);
      if (previous) return previous.state;
      // Synchronous compare-and-claim within this fixture. Never release
      // on an ambiguous response, even if the coordinator restarts.
      const available = checkSlot(plan.slot);
      if (available!=='available') return available;
      const row = {id:++attempts,slot:plan.slot,tries:++a.tries,state:'reconcile'};
      journal.set(ticket,row);
      if (response==='ok' || response==='lost_reply') provider.add(row.id);
      if (response==='ok') row.state='mock_held';
      if (response==='rejected') row.state='released';
      return row.state;
    }

    function reconcile(ticket) {
      const row = journal.get(ticket);
      if (!current() || !row) return 'ignored';
      if (row.state==='reconcile' && busy!==null && now<calendarUntil && response==='ok') {
        // Fixture lookups are definitive. No inferred absence from a timeout.
        row.state = provider.has(row.id) ? 'mock_held' : 'released';
      }
      return row.state;
    }

    function transfer(session,reason,consent) {
      const s = sessions.get(session);
      if (!current() || !s || s.stopped || now>=s.expires || s.transfer ||
          arguments.length!==3 ||
          !['urgent','person','customer','declined_ai','complaint','uncertain'].includes(reason))
        return {status:'blocked'};
      if (reason==='customer' ? s.read?.()?.scope!=='handoff' : s.call?.view().state!=='human_option')
        return {status:'blocked'};
      if (consent!==true) return {status:'offer_only'};
      // Reason is a fixture operator decision. The only targets are these
      // two fictional queues. Neither receives a summary or contact details.
      const urgent = reason==='urgent';
      const route = urgent ? 'support' : 'desk';
      if (!staffed(now) || !(urgent ? support : desk)) {
        s.stopped=true;
        return {status:urgent ? 'urgent_fallback' : 'fallback'};
      }
      const ticket = token();
      s.transfer = {ticket,reason,route,revision:interruption[route],expires:now+30_000};
      return {status:'mock_pending',route,ticket};
    }

    function signal(session,ticket,event) {
      const s = sessions.get(session);
      const t = s?.transfer;
      if (!current() || !t || ticket!==t.ticket || s.stopped) return 'ignored';
      const urgent = t.reason==='urgent';
      s.stopped=true;
      if (['stop','disconnect','interrupt','disabled'].includes(event) ||
          (t.reason==='customer' && s.read?.()?.scope!=='handoff')) return 'ended';
      if (event==='accepted' && now<t.expires && now<s.expires && t.revision===interruption[t.route] &&
          staffed(now) && (urgent ? support : desk)) return 'mock_answered';
      return urgent ? 'urgent_fallback' : 'fallback';
    }

    return Object.freeze({
      open,availability,approve,claim,reconcile,transfer,signal,
      poll(session,ticket) {
        const s=sessions.get(session);
        const t=s?.transfer;
        if (!current() || !t || ticket!==t.ticket || s.stopped) return 'ignored';
        if (t.reason==='customer' && s.read?.()?.scope!=='handoff') {
          s.stopped=true;
          return 'ended';
        }
        if (now>=t.expires || now>=s.expires || t.revision!==interruption[t.route] || !staffed(now))
          return signal(session,ticket,'timeout');
        return 'mock_pending';
      },
      stop(session) {
        const s=sessions.get(session);
        if (current() && s) s.stopped=true;
      },
      advance(ms) {
        if (!current() || !Number.isSafeInteger(ms) || ms<0 || ms>7*24*60*minute) return false;
        now+=ms;
        return true;
      },
      staffing(options) {
        if (!current()) return;
        desk=options?.desk===true;
        support=options?.support===true;
        if (!desk) interruption.desk++;
        if (!support) interruption.support++;
      },
      calendar(intervals,outcome) {
        if (!current()) return;
        const valid=validBusy(intervals) && ['ok','rejected','lost_reply','lost_request'].includes(outcome);
        calendarUntil=valid ? now+30_000 : 0;
        busy=valid ? intervals.map(([a,b])=>[a,b]) : null;
        response=valid ? outcome : null;
      },
      // Model loss of every coordinator object. The external fixture's
      // accepted IDs and a serialized copy of minimal journal rows survive.
      crash() {
        if (!current()) return null;
        const rows=JSON.parse(JSON.stringify([...journal.values()]));
        journal=new Map(rows.map(row=>[token(),row]));
        busy=null;
        desk=support=false;
        return coordinator();
      },
      recover() {
        if (!current()) return null;
        const counts={reconcile:0,released:0,mock_held:0};
        for (const key of journal.keys()) counts[reconcile(key)]++;
        return counts;
      },
      restart() {
        if (!current()) return null;
        busy=null;
        desk=support=false;
        return coordinator();
      },
      get attempts() { return attempts; }
    });
  }
  return coordinator();
}
