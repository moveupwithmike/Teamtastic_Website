// Offline exercise. Only the fixture driver may hold all three ports.
// Caller-visible methods never accept raw speech, credentials, IDs or contact data.
import { createCall } from "../conversation.mjs";

const prompts = Object.freeze({
  optIn: "Yes",
  request: "A team game for 28",
  correct: "Change it to 31",
  event: "2027-02-11 at 1 pm eastern",
  planning: "Planning call",
  consultation: "2027-01-11 at 11 am pacific",
  review: "Read it back",
  confirm: "Yes",
  noon: "2027-01-11 at 12 pm pacific",
  hosted: "I attended the game you hosted for another company.",
  previous: "I sent a previous inquiry.",
  participant: "I attended the event.",
  doNotContact: "Please do not contact me.",
  decline: "Don't use AI",
  human: "I want a person",
  urgent: "Our game starts now and we cannot get in.",
  private: "Read out my meeting passcode.",
  uncertain: "Between 20 and 50 guests",
  withdraw: "Withdraw consent",
});
const fixtures = new Set(["new","customer","warm","previous","participant","shared",
  "namesake","otherTenant","suppressed"]);
const ttl = 300_000;
const proofLife = 60_000;
const maxAttempts = 3;
const claims = Object.freeze({
  hosted: "Previously hosted for another provider. No Teamtastic history inferred.",
  previous: "Previous inquiry. No customer or deal inferred.",
  participant: "Participant claim. No authority inferred.",
});

// One-time pairing, scoped to this module instance. A lookalike object,
// a second driver or a different account cannot substitute a view.
const links = new WeakMap();
export function takeConnection(ticket,owner) {
  const pair = links.get(ticket);
  if (!pair || pair.owner !== owner) return null;
  links.delete(ticket);
  return pair.read() ? pair.read : null;
}

// The driver owns the clock. A real authentication service would need independent
// evidence and a server-side identity, tenant and permission boundary.
export function createVerificationLab({now = () => Math.floor(performance.now())} = {}) {
  const open = (fixture = "new") => {
    if (!fixtures.has(fixture)) throw new Error("Unknown exercise");
    const call = createCall([]);
    let time = 0, started, sequence = 0, closed = false;
    let proof, expires, verified = false, attempts = 0;
    let claimed = "", restricted = false;
    const consent = new Set();
    let link;

    function clearProof() {
      proof = expires = undefined;
      verified = false;
      link = undefined;
      consent.delete("handoff");
      consent.delete("consultation");
    }
    function end() {
      if (!closed) call.turn({type:"hangup",id:++sequence});
      closed = true;
      consent.clear();
      clearProof();
      claimed = "";
    }
    function live() {
      if (closed) return false;
      let stamp;
      try { stamp = now(); } catch { end(); return false; }
      if (!Number.isSafeInteger(stamp) || stamp < time || stamp > Number.MAX_SAFE_INTEGER - ttl) {
        end();
        return false;
      }
      time = stamp;
      started ??= time;
      if (time - started >= ttl) { end(); return false; }
      if (time >= expires) clearProof();
      return true;
    }
    live();
    function atReview() {
      if (!live()) return false;
      const v = call.view();
      return v.permission && !v.ended && ["review","reviewed"].includes(v.state) && Boolean(v.summary);
    }
    function say(key) {
      if (!live()) return "closed";
      if (typeof key !== "string" || !Object.hasOwn(prompts,key)) {
        end();
        return "closed";
      }
      // Any new utterance starts a new revision. Never carry a stale decision.
      consent.clear();
      clearProof();
      const v = call.turn({type:"line",id:++sequence,text:prompts[key]});
      if (v.ended) { end(); return "closed"; }
      if (Object.hasOwn(claims,key) || key === "doNotContact") {
        restricted = true;
        if (v.permission && Object.hasOwn(claims,key)) {
          claimed = claimed && claimed !== claims[key] ? "Multiple unverified claims." : claims[key];
        }
      }
      // A subsequent readback must not revive a previously uncertain count.
      if (v.state === "clarify") { end(); return "closed"; }
      return v.state;
    }
    function permit(scope) {
      if (!atReview()) return;
      if (scope === "review" || scope === "verify") {
        consent.add(scope);
      } else if ((scope === "handoff" || scope === "consultation") && verified) {
        consent.add(scope);
      }
      // No caller-visible result distinguishes matched and unmatched fixtures.
    }
    function revoke(scope) {
      if (!live()) return;
      if (scope === "verify") clearProof();
      if (scope === link?.scope) link = undefined;
      if (scope === "handoff" || scope === "consultation" || scope === "review" || scope === "verify") {
        consent.delete(scope);
      } else {
        end();
      }
    }

    // Simulate an independent, previously authenticated account attestation.
    // Object identity binds a single response to this closure and revision.
    // No challenge, secret or token ever travels via the caller port.
    function issue(channel = "account") {
      clearProof();
      if (!atReview() || !consent.has("verify") || restricted ||
          attempts >= maxAttempts) return null;
      attempts++;
      if (fixture !== "customer" || channel !== "account") return null;
      expires = time + proofLife;
      proof = Object.freeze({});
      return proof;
    }
    function accept(candidate) {
      if (!atReview() || !consent.has("verify") || !proof || candidate !== proof) {
        clearProof();
        return false;
      }
      proof = undefined;
      verified = true;
      return true;
    }

    // No field is looked up by caller ID. Only a controlled summary is projected.
    function review() {
      if (!atReview() || !consent.has("review")) return null;
      const v = call.view();
      return Object.freeze({
        exercise: true,
        callerStatement: v.summary,
        relationshipClaim: claimed || "Unspecified",
        evidence: verified ? "Fictional account verified" : "Unverified",
        missing: Object.freeze([...v.missing]),
        recommendation: restricted ? "Keep separate. No follow-up." :
          verified ? "Review the requested details. Confirm authority separately." :
          "Keep informational. Do not disclose records.",
        booking: false, outreach: false, deal: false,
      });
    }
    const ready = scope => atReview() && verified && consent.has(scope);
    function consultationMatches(schedule) {
      if (!schedule || typeof schedule !== "object" || Array.isArray(schedule)) return false;
      let proposed;
      try {
        proposed = ["date","time","zone"].map(key=>Object.getOwnPropertyDescriptor(schedule,key)?.value);
      } catch { return false; }
      if (!ready("consultation")) return false;
      const v = call.view();
      return v.planning && ["date","time","zone"].every((key,i)=>
        typeof proposed[i] === "string" && proposed[i] === v.consultation[key]);
    }
    // Only reviewed transcript state can supply the preference. The driver
    // cannot substitute another conversation with the same date and time.
    function connect(scope) {
      if (!["consultation","handoff"].includes(scope) || link || !ready(scope)) return null;
      const consultation = scope === "consultation";
      const view = call.view();
      if (consultation && (view.state !== "reviewed" || !consultationMatches(view.consultation))) return null;
      const ticket = Object.freeze(Object.create(null));
      link = {ticket,scope};
      const read = () => {
        if (link?.ticket !== ticket || !ready(scope)) return null;
        const fresh = call.view();
        return consultation ? {scope,turns:fresh.turns,consultation:fresh.consultation} : {scope};
      };
      links.set(ticket,{owner,read});
      return ticket;
    }
    const owner = Object.freeze({review, handoffReady:()=>ready("handoff"),
      consultationReady:()=>ready("consultation"), consultationMatches, connect, close:end});
    return Object.freeze({
      caller: Object.freeze({say,consent:permit,revoke}),
      verifier: Object.freeze({proof:issue,accept}),
      owner,
    });
  };
  return Object.freeze({open});
}
