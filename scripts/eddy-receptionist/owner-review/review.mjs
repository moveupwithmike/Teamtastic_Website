import { createCall } from "../conversation.mjs";
import { corporateFaqs } from "../../../src/lib/corporate-faqs.js";

// Fixed fictional inputs only. The fixture title and coaching notes describe
// the exercise. They are never inferred from a phone number or a CRM match.
const exercises = [
  {
    title: "A host they remember", priority: "Check identity",
    lines: ["Yes", "You hosted us at your old company. I attended the game."],
    state: "unverified",
    gap: "Who arranged the event, which company provided it and whether this caller can approve a purchase.",
    guidance: "Treat this as an attendee’s recollection. Keep the other provider’s event separate from Teamtastic customer history. Ask what they need today."
  },
  {
    title: "An event in progress", priority: "Urgent",
    lines: ["Yes", "Our game starts now and we cannot get in."],
    state: "human_option",
    gap: "Identity, event ownership and the correct support destination.",
    guidance: "In a live service, prioritize a verified human support route. Never read out a joining link or promise a transfer."
  },
  {
    title: "A shared office line", priority: "Privacy",
    lines: ["Yes", "We share a caller ID. Which company is booked?"],
    state: "private",
    gap: "Who is using the line and whether they are authorized.",
    guidance: "A shared line proves nothing about identity. Decline the lookup without confirming a booking exists."
  },
  {
    title: "Two organizers with the same name", priority: "Privacy",
    lines: ["Yes", "My name matches another organizer. Look up their event."],
    state: "private",
    gap: "Identity, organization and authority to see another account.",
    guidance: "Keep accounts separate. Never reveal event details or suggest possible matches."
  },
  {
    title: "An earlier inquiry", priority: "Check identity",
    lines: ["Yes", "I asked about a game last year. I’m only gathering information."],
    state: "no_send",
    gap: "Whether the inquiry exists, whether it was theirs and whether they intend to buy.",
    guidance: "Keep this informational. Leave previous inquiries separate from active deals. No follow-up."
  },
  {
    title: "A corrected group size", priority: "Clarify",
    lines: ["Yes", "We want a team game for 46.", "It will be 28.", "Please read it back."],
    state: "review",
    gap: "Decision authority, calendar availability and event staffing.",
    guidance: "Use the latest count in the recap. Confirm the remaining details before discussing availability. No hold has been placed."
  },
  {
    title: "An ambiguous time", priority: "Clarify",
    lines: ["Yes", "November 7, 2027 at 1:30 AM in New York."],
    state: "clarify",
    gap: "The local clock repeats that hour. The intended instant is unclear.",
    guidance: "Ask for an unambiguous local time before interpreting the request. Leave the event unscheduled."
  },
  {
    title: "No clear permission", priority: "Privacy",
    lines: ["Maybe. We have a group of 64."],
    state: "permission",
    gap: "Clear permission to continue with the AI rehearsal.",
    guidance: "Pause intake and offer a choice. Do not capture details while the choice is unclear."
  },
  {
    title: "A request for a person", priority: "Privacy",
    lines: ["No AI. I want a person."],
    state: "human_option",
    gap: "No consent to continue with AI.",
    guidance: "Stop intake. A real human destination would require a separately approved handoff."
  },
  {
    title: "Permission withdrawn", priority: "Privacy",
    lines: ["Yes", "We want trivia for 93.", "Withdraw my consent.", "Please read it back."],
    state: "stopped",
    gap: "Further collection is prohibited.",
    guidance: "End the session and clear the practice details. Later speech must not reopen it."
  },
  {
    title: "Two separate dates", priority: "Clarify",
    lines: ["Yes", "2027-02-11 at 1 pm eastern", "Planning call", "2027-01-11 at 11 am pacific", "Read it back"],
    state: "review",
    gap: "Availability, staffing and the caller’s authority.",
    guidance: "Keep the January call separate from the February event. Each time is local to the stated zone. Neither is scheduled."
  }
];

export function reviews() {
  return exercises.map(({ title, lines, priority, state, gap, guidance }) => {
    const call = createCall(corporateFaqs);
    lines.forEach((text, i) => call.turn({ type: "line", id: i + 1, text }));
    const result = call.view();
    if (result.state !== state) throw Error("Unexpected rehearsal outcome for " + title);
    // Only the current controlled recap can enter a static exercise.
    const allowed = result.permission && !result.ended;
    const visible = allowed && state === "review";
    const permission = allowed ? "Practice only" : state === "stopped" ? "Withdrawn" :
      result.ended ? "Intake closed" : "Pending";
    return {
      title, priority, gap, guidance, state, permission,
      recap: visible ? result.summary : "",
      missing: visible ? result.missing : [],
      evidence: result.next
    };
  });
}
