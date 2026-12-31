"use client";

import { useState } from "react";
import { BellRing, CalendarClock, ChevronDown, Eye, FileText, History, Inbox, Search, Sunrise } from "lucide-react";
import styles from "./morning-sales-brief.module.css";

const groups = {
  customers: [BellRing, "Customers needing attention", "Time-sensitive issues for verified customers", "#fb8589"],
  inquiries: [Inbox, "New qualified inquiries", "New buying signals recorded today", "#ffae70"],
  followups: [CalendarClock, "Follow-ups due", "Due work and conversations to verify", "#f7d06c"],
  proposals: [FileText, "Proposals awaiting decisions", "Sent offers on open deals", "#67dfb2"],
  previous: [History, "Previous customers for review", "Verified Teamtastic events after the 90-day wait", "#78baff"],
  research: [Search, "New prospects for review", "Research only · no permission to contact", "#c4a2ff"],
};

const evidence = {
  payment: ["Payment issue", "Review the payment and refund records before taking any action."],
  service: ["Urgent customer task", "Check the customer’s event details and the open issue."],
  qualified: ["Qualified inquiry", "Check the request, event date and availability against the latest thread."],
  intent: ["Strong buying signal", "Read the latest thread and confirm what the buyer requested."],
  reply: ["Earlier buying signal", "Check Gmail for a manual reply before deciding what remains open."],
  unresolved: ["Earlier qualified inquiry", "Check the thread and calendar for an answer or a booking."],
  due: ["Open sales action", "Compare the task with the last conversation and any newer booking."],
  call: ["Call outcome missing", "Verify whether the call happened before drawing a conclusion."],
  response: ["Message after proposal", "Check whether the message changes the offer or confirms a decision."],
  expired: ["Proposal deadline passed", "Verify the decision and terms before considering a new offer."],
  verify: ["Proposal status unclear", "Check the delivery record and deal stage. Avoid duplicate sends."],
  decision: ["Proposal sent", "Review the decision date and check the thread for any response."],
  cooldown: ["90-day review due", "Review the completed event, current relationship and contact preferences."],
  research: ["Research task open", "Verify the company, buyer role and evidence of fit."],
};

const communication = {
  none: "No matching response draft", hold: "Review only · no outreach",
  sent: "Provider accepted the proposal", uncertain: "Verify delivery first",
  proposal: "Unsent proposal on file", draft: "Response draft on file · verify the thread",
  stale: "Draft needs another review",
};

const stamp = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York",
});
const day = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

function Opportunity({ card, asOf, first }) {
  const [reason, next] = evidence[card.reason];
  const due = card.dueAt && (Date.parse(card.dueAt) < Date.parse(asOf) ? "Overdue" : "Due");
  return (
    <details className={styles.row} open={first}>
      <summary>
        <span>
          <strong>{card.company || card.name || "Identity needs review"}</strong>
          <small>{[card.company && card.name, reason].filter(Boolean).join(" · ")}</small>
        </span>
        {card.dueAt && <span className={styles.due}>{due} · {stamp.format(new Date(card.dueAt))}</span>}
        <ChevronDown size={17} aria-hidden="true" />
      </summary>
      <dl>
        <dt>Evidence</dt>
        <dd>{reason}{card.evidenceAt && " · " + stamp.format(new Date(card.evidenceAt))}
          {card.score !== null && " · Score " + card.score}</dd>
        {(card.interest || card.eventDate) && <><dt>Interest</dt>
          <dd>{[card.interest, card.eventDate && day.format(new Date(card.eventDate))].filter(Boolean).join(" · ")}</dd></>}
        {card.deadline && <><dt>Decision date</dt><dd>{day.format(new Date(card.deadline))}</dd></>}
        <dt>Next step</dt><dd>{next}</dd>
        <dt>Communication</dt><dd>{communication[card.communication]}</dd>
      </dl>
    </details>
  );
}

// Selection and expansion only affect this view. There are no action handlers,
// provider clients or browser-side data requests.
export default function MorningSalesBrief({ brief }) {
  const [selection, select] = useState(null);
  if (!brief) return null;
  if (!brief.ready) return (
    <section className={styles.panel} aria-label="Morning sales brief">
      <h2>Eddy’s Morning Sales Brief</h2>
      <p role="alert">Sales priorities are unavailable. Check the source records before making decisions.</p>
    </section>
  );
  const active = brief.sections.find(section => section.key === selection)
    || brief.sections.find(section => section.total) || brief.sections[0];
  const [,title,description] = groups[active.key];
  return (
    <section className={styles.panel} aria-labelledby="sales-brief-heading">
      <header className={styles.header}>
        <span className={styles.sun}><Sunrise size={24} aria-hidden="true" /></span>
        <div>
          <h2 id="sales-brief-heading">Eddy’s Morning Sales Brief</h2>
          <p>As of <time dateTime={brief.asOf}>{stamp.format(new Date(brief.asOf))} ET</time></p>
        </div>
        <span className={styles.badge}><Eye size={14} aria-hidden="true" />Read only</span>
      </header>
      <div className={styles.grid}>
        <div className={styles.menu} role="group" aria-label="Today's priorities">
          {brief.sections.map(section => {
            const [Icon, label,,color] = groups[section.key];
            return (
              <button type="button" key={section.key} aria-pressed={active.key === section.key}
                onClick={() => select(section.key)} aria-controls="sales-brief-details">
                <Icon size={18} color={color} aria-hidden="true" />
                <span>{label}</span><strong style={{color}}>{section.total}</strong>
              </button>
            );
          })}
        </div>
        <div className={styles.content} id="sales-brief-details" key={active.key}>
          <h3 aria-live="polite">{title} · {active.total}</h3>
          <p>{description}</p>
          {active.total > active.cards.length && <p>Showing the first {active.cards.length} of {active.total}.</p>}
          {!active.total && <p className={styles.empty}>No matching records in this category.</p>}
          {active.cards.map((card, index) => <Opportunity key={index} card={card} asOf={brief.asOf} first={index===0} />)}
        </div>
      </div>
      <footer className={styles.note}>
        {!brief.mailboxCurrent && <strong>Gmail sync is incomplete or out of date. </strong>}
        Replies sent directly in Gmail may be missing. Check the thread before following up.
      </footer>
    </section>
  );
}
