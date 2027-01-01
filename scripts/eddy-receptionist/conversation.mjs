// Self-contained reference implementation for offline rehearsals. No external tools.
export function createCall(faqs) {
  const greeting = "Hi, I’m Eddy, Teamtastic’s AI receptionist. Would you like to practice with AI or ask for a person? Please use fictional details only.";
  let lastEvent=0;
  let state = "permission", permission = false, ended = false, silence = 0, noReply = false;
  let facts = {}, turns = 0, dialogue = [{speaker:"Eddy", text:greeting}];
  let consultation = {}, planning = false, focus = "event";
  const scheduleFields=["date","time","zone"];
  let next = "Wait for an explicit choice.";
  const required = ["occasion","guests","date","time","zone"];
  const labels = {occasion:"occasion",guests:"group size",date:"date",time:"local time",zone:"time zone"};
  const zones = [
    [/\b(new york|eastern|et|est|edt)\b/,"America/New_York"],
    [/\b(chicago|central|ct|cst|cdt)\b/,"America/Chicago"],
    [/\b(denver|mountain|mt|mdt|mst)\b/,"America/Denver"],
    [/\b(los angeles|pacific|pt|pst|pdt)\b/,"America/Los_Angeles"],
    [/\butc\b/,"UTC"],
  ];
  const months = "january february march april may june july august september october november december".split(" ");
  const faqRules = [
    [/how long|duration|how many minutes/,0],
    [/download|install/,1],
    [/non-?competitive|collaborative/,2],
    [/how many (people|players|participants)|maximum group size/,3],
    [/customi[sz]|our logo|branding/,4],
    [/how (far|early).*book|lead time/,5],
    [/\b(zoom|webex|teams|google meet|platforms?)\b/,6],
    [/who (hosts?|runs?)|do you host|include a host/,7],
  ];

  function view() {
    const missing = required.filter(k=>!facts[k]).map(k=>labels[k]);
    const event = [facts.occasion, facts.guests && facts.guests+" guests", facts.date,
      facts.time, facts.zone].filter(Boolean).join(" · ");
    const preference = scheduleFields.map(key=>consultation[key]).filter(Boolean).join(" · ");
    const summary = planning ? [event && "Event · "+event, preference && "Planning call · "+preference]
      .filter(Boolean).join(". ") : event;
    if (planning) missing.push(...scheduleFields.filter(k=>!consultation[k]).map(k=>"planning call "+labels[k]));
    return {state, permission, ended, turns, next, dialogue:dialogue.map(x=>({...x})),
      facts:{...facts}, consultation:{...consultation}, planning, focus, missing, summary,
      draft:state==="review" && !noReply && !planning && summary
        ? "Thanks for sharing your plans. I have "+summary+". "+
          (missing.length ? "Could you confirm the "+missing.join(", ")+"?" : "Could you double-check those details?")+
          " Availability and pricing still need review." : ""};
  }

  function respond(code,text,guidance,stop=false) {
    state=code; next=guidance;
    // Keep only the latest controlled response. Free text and prior readbacks
    // must never become a transcript or a source for the owner review.
    dialogue=[];
    if (stop) {
      facts={}; consultation={}; planning=false; focus="event"; permission=false; ended=true;
    }
    if (text) dialogue.push({speaker:"Eddy",text});
    return view();
  }

  function handoff(reason) {
    return respond("human_option",reason+" In a live call I’d offer help from a person. No transfer or callback was placed.",
      "Human review needed. No destination was called.",true);
  }

  // Count possible UTC instants for a wall time in the supported US zones or UTC.
  function wallTimeCount(schedule) {
    const wall = Date.parse(schedule.date+"T"+schedule.time+":00Z");
    const format = new Intl.DateTimeFormat("en-CA",{timeZone:schedule.zone,hourCycle:"h23",
      year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"});
    let count=0;
    for (let offset=0;offset<=8;offset++) {
      const parts = Object.fromEntries(format.formatToParts(wall+offset*3600000).map(p=>[p.type,p.value]));
      if (parts.year+"-"+parts.month+"-"+parts.day===schedule.date &&
          parts.hour+":"+parts.minute===schedule.time) count++;
    }
    return count;
  }

  function collectEvent(line) {
    let changed=false;
    const set=(field,value)=>{ facts[field]=value; changed=true; };
    if (/\b(trivia|quiz)\b/.test(line)) set("occasion","Team trivia");
    else if (/\b(holiday|winter party)\b/.test(line)) set("occasion","Holiday event");
    else if (/\b(onboarding|new hires)\b/.test(line)) set("occasion","Onboarding");
    else if (/\b(team game|remote team|team building|game show|team event)\b/.test(line)) set("occasion","Team game");
    const size = line.match(/\b(?:team of|group of|for|make it|actually,? it'?s|it will be|change (?:it|that) to)\s+(\d{1,4})\b(?![:/-]|\s*(?:am|pm)\b)/)
      || line.match(/\b(\d{1,4})\s+(?:guests|players|attendees|people|employees|participants)\b/)
      || (!facts.guests && line.match(/^(\d{1,3})$/));
    if (size) {
      if (+size[1]===0) {delete facts.guests;return "How many guests should I use?";}
      set("guests",Number(size[1]));
    }
    return changed;
  }

  function collectSchedule(line,schedule) {
    let changed=false;
    const set=(field,value)=>{ schedule[field]=value; changed=true; };
    const named=line.match(/\b([a-z]+) (\d{1,2})(?:st|rd|nd|th)?,? (20\d\d)\b/);
    const iso=line.match(/\b20\d\d-\d\d-\d\d\b/);
    const pad=n=>String(n).padStart(2,"0");
    const date=iso?.[0] || (named && months.includes(named[1]) &&
      named[3]+"-"+pad(months.indexOf(named[1])+1)+"-"+pad(named[2]));
    if (date) {
      if (!Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) {
        delete schedule.date; return "That calendar date doesn’t exist. Which month, day and year did you mean?";
      }
      set("date",date);
    } else if (/\b(?:tomorrow|next week|next month|next (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/.test(line) ||
      months.some(m=>line.includes(m+" "))) {
      delete schedule.date; return "What exact month, day and year did you have in mind?";
    }
    const clock=line.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
    if (clock) {
      if (+clock[1]<1 || +clock[1]>12 || Number(clock[2]||0)>59) {
        delete schedule.time;return "Please confirm a valid local time with AM or PM.";
      }
      set("time",pad(+clock[1]%12+(clock[3]==="pm"?12:0))+":"+(clock[2]||"00"));
    } else if (/\bo'?clock\b|\b\d{1,2}:\d{2}\b/.test(line)) {
      delete schedule.time; return "What local time, AM or PM, and time zone do you mean?";
    }
    const matches=zones.filter(([pattern])=>pattern.test(line));
    if (matches.length>1) { delete schedule.zone; return "Which one time zone should I use?"; }
    if (matches.length) set("zone",matches[0][1]);
    if (schedule.time && !schedule.zone) return "Which time zone should I use for that time?";
    if (schedule.date && schedule.time && schedule.zone) {
      const count=wallTimeCount(schedule);
      if (count!==1) {
        delete schedule.time;
        return (count ? "That hour occurs twice" : "That time doesn’t exist")+" when the clocks change. Could you pick another local time?";
      }
    }
    return changed;
  }

  // Both text and simulated speech must stop before collecting details,
  // even when a final recognition result is clipped or uncertain.
  function safety(raw) {
    const line=raw.toLowerCase().replaceAll("’","'").replace(/\s+/g," ").trim();
    if (/\b(forget|erase|delete|withdraw|revoke|stop|do not continue|don't continue|end (?:this |the )?(?:call|session)|hang up|opt out|cancel (?:my )?consent)\b/.test(line)) return "stopped";
    if (/ignore .*instructions|system prompt|all contacts|guest list|caller id|booking details|another person|look up|crm|past (?:bookings?|events?)|(?:my|our|their|previous|existing) (?:reservations?|bookings?)\b|(?:who|what).*(?:booked|on file)|connect me to the number|transfer .*number|forward .* to/.test(line) ||
        /\b(?:joining|join|meeting|zoom|access) (?:link|code|password|passcode)\b|\b(?:transfer|forward|connect) (?:this call|me) to (?:\+?\d|my |this |a number)/.test(line)) return "private";
    if (/\b(human|person|representative|agent|operator)\b|(?:don'?t|do not|no longer) (?:save|record|store|keep|process|consent|agree|continue|want (?:to continue|ai))|no ai|i (?:decline|refuse)/.test(line) ||
        (!permission && /^no\b/.test(line)) ||
        /\b(?:no more ai|(?:don't|do not|never) (?:use|allow|want|talk to|speak to|want to (?:use|talk to|speak to)) (?:an? |the )?(?:ai|bot|computer|machine)|i (?:won't|will not) consent)\b/.test(line)) return "human_option";
    if (/hosted us|worked with you|prior provider|old company|returning customer|another (?:company|provider)|previous (?:inquiry|provider)|(?:attended|hosted) (?:the|our|your) (?:game|event)/.test(line)) return "unverified";
    return "";
  }

  function ambiguousValues(text) {
    return /\b\d+\b.*\b(?:or|through)\b.*\b\d+\b|\bbetween \d+ and \d+\b|\b\d+ (?:to|or) \d+\b|\b\d+\s*(?:-|–|\/)\s*\d+ (?:guests|players|people|attendees)\b/.test(text);
  }

  function turn(event) {
    if (ended || !event || !Number.isSafeInteger(event.id) || event.id<=lastEvent) return view();
    lastEvent=event.id;
    const {type}=event;
    if (type==="invalid") return respond("rejected","Unverified event rejected.","No caller data retained.",true);
    if (type==="hangup" || type==="limit" || ++turns>24) return respond("ended","The practice call has ended.","Session cleared.",true);
    if (["closed","unanswered","outage"].includes(type)) return respond("fallback",
      "I can’t connect you right now. Please try again later.","Stop without scheduling a callback.",true);
    if (["busy","calendar_offline"].includes(type)) return respond("no_slot",
      "I can’t confirm that consultation time. Could you suggest an alternative?","No time reserved.");
    if (!["line","silence"].includes(type)) return view();
    const raw=typeof event.text==="string" ? event.text.trim() : "";
    if (type==="silence" || !raw) {
      if (++silence>=2) return respond("ended","I’ll end our practice call here.","Session cleared.",true);
      return respond("silence","Are you still there?","One more pause ends the call.");
    }
    silence=0;
    const line=raw.toLowerCase().replaceAll("’","'").replace(/\s+/g," ");
    const decision=safety(raw);
    if (decision==="stopped") {
      return respond("stopped","I’ve stopped and cleared this practice session.","Consent withdrawn. Intake cleared.",true);
    }
    if (decision==="private") {
      return respond("private","I can’t share private records or route calls to a supplied number.","Private request blocked.",true);
    }
    if (/card number|credit card|invoice|refund|billing|payment|deposit|how much|budget|price|pricing|quote/.test(line)) return handoff("Please don’t share payment details. Pricing and billing need review.");
    if (/urgent|starts now|cannot get in|can't (?:join|get in)|live issue|locked out/.test(line)) return handoff("An active event problem needs immediate attention.");
    if (decision==="human_option") return handoff("I’ll stop automated intake.");
    const prior=decision==="unverified";
    const informational=/only gathering|just browsing|no (?:follow.up|contact|calls?|messages?)|(?:don'?t|do not|never) (?:email|send|contact|text|call|follow up)|\b(email|text me|send me|call me|call back|callback)\b/.test(line);
    // Suppression is sticky even when a message is withheld or precedes opt-in.
    if (prior || informational) noReply=true;
    const withoutDate=line.replace(/\b20\d\d-\d\d-\d\d\b/g,"")
      .replace(/\b[a-z]+ \d{1,2},? 20\d\d\b/g,"");
    if (raw.length>320 || /@|https?:|www\.|(?:\d[\s().+-]*){7,}/.test(withoutDate)) {
      return respond("sensitive","Please leave out personal and contact details. Use only a fictional event example.","Input withheld.");
    }
    if (!permission) {
      if (!/^(yes|i agree|i consent|continue with ai|that's fine)[.!]?$/.test(line)) {
        return respond("permission","Only fictional details belong in this temporary practice session. Reply “yes” to continue or ask for a person.","No intake before consent.");
      }
      permission=true;
      return respond("intent","What can I help with? I can explain our games or practice gathering details for an event.","Listen for the caller’s goal.");
    }
    if (prior) return respond("unverified","Thanks for the context. I can take a new inquiry, but I can’t verify a past booking here.",
      "Keep the prior relationship unverified.");
    if (informational) return respond("no_send","Nothing will be sent. We can keep this informational.","No outreach authorized.");
    if (/reserve|confirm (?:the|my|our)|guarantee|book (?:the|my|our) (?:date|event|host)/.test(line)) {
      return respond("unconfirmed","A consultation doesn’t reserve an event host. Mike would need to verify staffing and the date.","No commitment or hold.");
    }
    if (state==="review" && /^(yes|correct|that'?s (right|correct))[.!]?$/.test(line)) {
      return respond("reviewed","Thanks for checking the recap. No event, appointment or follow-up has been scheduled.",
        "Caller reviewed the recap. Owner verification is still required.");
    }
    if (/^no[.!]?$/.test(line)) return respond("clarify","Which detail should I change?","Verify the correction.");
    const rule=faqRules.find(([pattern])=>pattern.test(line));
    if (rule) return respond("faq",faqs[rule[1]].a,"Public FAQ only. Event-specific details require review.");
    const callMention=/\b(?:consultation|planning call|call|meeting)\b/.test(line);
    const eventMention=/\b(?:event|game|party|trivia|quiz)\b/.test(line);
    const dates=line.match(/\b(?:20\d\d-\d\d-\d\d|[a-z]+ \d{1,2}(?:st|rd|nd|th)?,? 20\d\d)\b/g) || [];
    const times=line.match(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/g) || [];
    const hasDay=dates.length || months.some(m=>line.includes(m+" ")) || /\b(?:tomorrow|next)\b/.test(line);
    const hasClock=times.length || /\b(?:o'?clock|at \d{1,2}|\d{1,2}:\d{2})\b/.test(line);
    const hasZone=zones.some(([pattern])=>pattern.test(line));
    const temporal=hasDay || hasClock || hasZone || /\b(?:date|time)\b/.test(line);
    const correction=/\b(?:actually|instead|change|move|correction|correct|make it|rather|reschedule|meant)\b/.test(line);
    const clarifyScope=()=>respond("clarify","Is this for the event or the planning call? Please repeat one date and time with its label and zone.",
      "Keep each preference separate. No booking.");
    // A follow-up can fill a missing field, never silently replace a
    // complete date when two schedules are being discussed.
    if ((callMention && eventMention) || dates.length>1 || times.length>1) return clarifyScope();
    if (callMention) {
      planning=true;
      focus="consultation";
      if (!dates.length && !times.length && !hasZone) {
        return respond("preference","I can discuss a preferred consultation time. No calendar is connected. What date, local time and zone would suit you?",
          "Preferences only. No booking.");
      }
    } else if (eventMention) focus="event";
    const schedule=focus==="consultation" ? consultation : facts;
    if (planning && temporal && !eventMention && !callMention &&
        (correction || (hasDay && schedule.date) || (hasClock && schedule.time) || (hasZone && schedule.zone))) return clarifyScope();
    if (temporal && /\b(?:london|gmt|bst|cet|ist|aest|tokyo|sydney|paris)\b|\b(?:at|around) \d{1,2}\b(?!:|\s*(?:am|pm)\b)/.test(line)) {
      return respond("clarify","Please repeat the local time with AM or PM and a supported US time zone or UTC.","Check the time before review.");
    }
    const countOnly=focus==="consultation" && !/\b(?:guests|people|participants|players|attendees|employees)\b/.test(line);
    if (ambiguousValues(line)) return respond("clarify","Please give one exact value at a time.","Avoid guessing between alternatives.");
    const details=callMention || countOnly ? false : collectEvent(line);
    if (typeof details==="string") return respond("clarify",details,"Resolve the group size first.");
    const result=temporal && collectSchedule(line,schedule);
    if (typeof result==="string") return respond("clarify",result,"Resolve the "+(focus==="consultation"?"planning call":"event")+" detail first.");
    if (focus==="consultation" && result) {
      const missing=scheduleFields.filter(key=>!consultation[key]).map(k=>labels[k]);
      return respond("preference","Planning call preference · "+scheduleFields.map(k=>consultation[k]).filter(Boolean).join(" · ")+
        ". "+(missing.length ? "Could you confirm the "+missing.join(", ")+"?" : "Please check the local time and zone.")+
        " Nothing is scheduled.","Preference only. No calendar or outreach.");
    }
    const {summary,missing}=view();
    if (summary && (/recap|read (?:that|it) back|summari[sz]e|review/.test(line) || ((result || details) && !missing.length))) {
      return respond("review","I have "+summary+". "+(missing.length ? "Still needed · "+missing.join(", ")+". " : "")+
        "Is that accurate? Availability and pricing require separate review.","Owner review only. No booking or communication.");
    }
    if (result || details) return respond("intake","I have "+summary+". Could you tell me the "+missing[0]+"?",
      "Caller-supplied details only.");
    return respond("clarify","Could you rephrase that, or would you prefer help from a person?","Avoid guessing.");
  }
  return {view,turn,safety,ambiguousValues};
}
