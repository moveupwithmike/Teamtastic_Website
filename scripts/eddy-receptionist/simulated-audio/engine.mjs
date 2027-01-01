// No audio devices or transport. A tick is the only way the simulated clock moves.
export function makeLab(createCall,faqs,normalizeSpeech) {
  let generation=0, active;
  function open() {
    active?.stop();
    const session=++generation;
    const call=createCall(faqs);
    let now=0, lastId=0, utterance=0, pending=0, sequence=0, attempts=0;
    let playback=null, ticket=0, pendingDay="", candidate=null, awaitingZone=false;
    let needsScheduleLabel=false;
    let info=call.view().dialogue[0].text, result="Ready", ended=false;
    const counts={finals:0,ignored:0,partials:0,interrupts:0,played:0,clarifications:0};
    function view() {
      const base=call.view();
      return {session,now,ended,state:base.state,permission:base.permission,
        facts:base.facts,consultation:base.consultation,turns:base.turns,summary:base.summary,reply:info,result,
        pending,playback:playback?.phase || "idle",ticket:playback?.ticket || 0,counts:{...counts}};
    }
    function ignore() {counts.ignored++;result="Ignored";return view();}
    function cancel() {
      if (playback) counts.interrupts++;
      playback=null;
      pending=0;
    }
    function stop(type="hangup") {
      needsScheduleLabel=false;
      cancel();candidate=null;pendingDay="";awaitingZone=false;
      const base=call.view().ended ? call.view() : call.turn({id:++sequence,type});
      ended=true;
      info=base.dialogue.at(-1).text;
      result="Cleared";
      return view();
    }
    function queue(text,reason) {
      info=text;result=reason;
      playback={phase:"queued",ticket:++ticket,at:now+150};
      return view();
    }
    function clarify(text) {
      counts.clarifications++;
      return queue(text,"Clarify");
    }
    function deliver(type,text) {
      const base=call.turn({id:++sequence,type,text});
      if (base.ended) return stop();
      return queue(base.dialogue.at(-1).text,"Accepted");
    }
    function tick(ms) {
      if (!Number.isSafeInteger(ms) || ms<0 || ms>180000) throw Error("Invalid clock step");
      now+=ms;
      if (now>=180000) return stop("limit");
      if (playback && now>=playback.at && playback.phase==="queued") {
        playback.phase="speaking";
        playback.at+=Math.max(800,Math.min(info.length*35,6000));
        counts.played++;
      }
      if (playback && now>=playback.at) playback=null;
      result=playback?.phase==="speaking"?"Simulated playback":"Clock advanced";
      return view();
    }
    function finish(event) {
      pending=0;
      if (++attempts>24) return stop("limit");
      const line=typeof event.text==="string"?event.text.trim().replace(/\s+/g," "):"";
      const decision=call.safety(line);
      if (["stopped","private","human_option"].includes(decision)) return deliver("line",line);
      // Existing fixture matches omit recognition. Explicit non-matches never
      // count as facts or confirmations, even if a recognizer emits a best guess.
      const uncertain=event.recognition!==undefined && event.recognition!=="single";
      if (uncertain || !line || line.length>320 || !Number.isFinite(event.confidence) ||
          event.confidence<0.9 || event.confidence>1 || event.clipped) {
        candidate=null;pendingDay="";awaitingZone=false;
        return clarify("I couldn’t make that out. Please repeat it.");
      }
      counts.finals++;
      const base=call.view();
      if (!base.permission) {
        // Recognition can end the interaction, never enable intake.
        if (/\b(human|person|operator|agent|no|decline|representative)\b|don['’]t save/i.test(line)) {
          return deliver("line","I want a person.");
        }
        return clarify("Intake is paused until the tester opts in on screen.");
      }
      if (decision==="unverified") {
        candidate=null;pendingDay="";awaitingZone=false;
        return deliver("line",line);
      }
      if (candidate && /^(yes|correct|that['’]s right)[.!]?$/i.test(line)) {
        const verified=candidate;
        candidate=null;
        return deliver("line",verified);
      }
      candidate=null;
      // Sensitive data and escalation requests must never be echoed in confirmation prompts.
      if (/@|https?:|www\.|card|invoice|billing|refund|payment|human|person\b|agent\b|private|ignore|contact|caller id|guest list|urgent|transfer|don['’]t|do not/i.test(line)) {
        pendingDay="";awaitingZone=false;
        return deliver("line",line);
      }
      const normalized=normalizeSpeech(line,pendingDay);
      pendingDay=normalized.day || "";
      // A rejected turn never reaches the conversation, so it cannot change
      // the current schedule. Require a label before accepting a replacement.
      const namesCall=/\b(?:consultation|planning call|call|meeting)\b/i.test(line);
      const namesEvent=/\b(?:event|game|party|trivia|quiz)\b/i.test(line);
      if (normalized.text && call.ambiguousValues(normalized.text)) {
        pendingDay="";awaitingZone=false;
        return clarify("Please give one exact value at a time.");
      }
      if (needsScheduleLabel || (normalized.ask && (namesCall || namesEvent))) {
        awaitingZone=false;
        pendingDay="";
        needsScheduleLabel=namesCall===namesEvent || Boolean(normalized.ask);
        if (needsScheduleLabel) return clarify("Please name the event or planning call and repeat the time with AM or PM and a supported US time zone or UTC.");
      }
      if (normalized.ask) {
        awaitingZone=normalized.ask.includes("UTC");
        return clarify(normalized.ask);
      }
      const text=normalized.text;
      // Never promote a fragment of a withheld number to a correction prompt.
      const withoutDates=text.replace(/\b20\d\d-\d\d-\d\d\b/g,"");
      if (/(?:\d[\s().+-]*){7,}/.test(withoutDates)) return deliver("line",text);
      const guests=text.match(/\b(?:make it|team of|group of|it will be|actually,? it's|for) (\d{1,3})\b(?![:/-]|\s*(?:am|pm)\b)/)
        || text.match(/\b(\d{1,3}) (?:guests|people|players|attendees)\b/);
      if (guests && base.facts.guests && +guests[1]!==base.facts.guests &&
          +guests[1]>0) {
        // An explicit replacement with a readback already supplies both values.
        if (text.includes("not "+base.facts.guests)) return deliver("line",text);
        candidate=guests[1]+" guests";
        return clarify("Did you mean "+guests[1]+" guests? Please confirm.");
      }
      // Retain the intended schedule when the replacement explicitly names it.
      if (awaitingZone && /\b(?:event|planning call|consultation|meeting)\b/.test(text)) {
        awaitingZone=false;
        return deliver("line",text);
      }
      if (awaitingZone) {
        const clock=text.match(/\b(1[0-2]|[1-9])(?::[0-5]\d)?\s*(?:am|pm)\s+(?:utc|eastern|central|mountain|pacific)\b/i);
        if (!clock) return clarify("Please repeat the time with a supported US time zone or UTC.");
        candidate=clock[0];
        awaitingZone=false;
        return clarify("Please confirm "+candidate.toUpperCase()+".");
      }
      return deliver("line",text);
    }
    function emit(event) {
      if (!event || event.session!==session || ended) return ignore();
      if (event.type==="stop" || event.type==="disconnect" || event.type==="hidden") return stop();
      if (!Number.isSafeInteger(event.id) || event.id<=lastId) return ignore();
      lastId=event.id;
      switch (event.type) {
        case "tick": return tick(event.ms);
        case "opt-in":
          if (call.view().permission) return ignore();
          cancel();return deliver("line","Yes");
        case "decline": return stop();
        case "noise": case "echo": return ignore();
        case "start":
          if (!Number.isSafeInteger(event.turn) || event.turn<=utterance) return ignore();
          cancel();utterance=pending=event.turn;
          result="Caller speaking";return view();
        case "partial":
          if (!pending || event.turn!==pending) return ignore();
          counts.partials++;
          // A partial may terminate intake. It cannot add facts or accept a correction.
          if (typeof event.text==="string" && ["stopped","human_option"].includes(call.safety(event.text))) {
            return deliver("line","Stop");
          }
          result="Partial ignored";return view();
        case "final":
          if (!pending || event.turn!==pending) return ignore();
          return finish(event);
        case "interrupt": cancel();candidate=null;pendingDay="";awaitingZone=false;result="Interrupted";return view();
        case "playback-end":
          if (!playback || event.ticket!==playback.ticket || playback.phase!=="speaking") return ignore();
          playback=null;result="Playback complete";return view();
        case "synthesis-failed": case "timeout":
          if (!playback || event.ticket!==playback.ticket) return ignore();
          return stop("outage");
        case "busy": case "calendar_offline": case "silence":
          cancel();candidate=null;pendingDay="";awaitingZone=false;
          return deliver(event.type);
        case "invalid": case "hangup": case "limit": case "closed": case "unanswered": case "outage":
          return stop(event.type);
        default:
          stop();throw Error("Unsupported action blocked");
      }
    }
    active={session,emit,view,stop};
    return active;
  }
  return {open};
}
