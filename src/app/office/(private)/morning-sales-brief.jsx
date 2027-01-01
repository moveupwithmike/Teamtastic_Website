"use client";

import { useState } from "react";
import { BellRing, CalendarClock, ChevronDown, Eye, FileText, History, Inbox, Search, Sunrise } from "lucide-react";
import { bands, rules } from "./calendar-labels";
import Preview from "./retention/preview";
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
const reviewTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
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

function CalendarReview({ card, first = false }) {
  const lost = card.kind === "lost";
  const type = lost ? "Closed-lost" : card.rule ? rules[card.rule] : "Customer review";
  return (
    <details className={styles.row} open={first}>
      <summary>
        <span>
          <strong>{card.company || card.name || "Identity needs review"}</strong>
          <small>{[card.company && card.name, type, card.confidence + " confidence"].filter(Boolean).join(" · ")}</small>
        </span>
        <span className={styles.window}>
          <time dateTime={card.day}>{day.format(new Date(card.day))}</time>
          {card.through && <> – <time dateTime={card.through}>{day.format(new Date(card.through))}</time></>}
        </span>
        <ChevronDown size={17} aria-hidden />
      </summary>
      <dl>
        <dt>Why this date</dt><dd>{card.explanation}</dd>
        {card.prior && <><dt>Prior event</dt><dd>{day.format(new Date(card.prior))}</dd></>}
        {card.interest && <><dt>Package</dt><dd>{card.interest}</dd></>}
        {card.expected && <><dt>Estimated event</dt><dd>{day.format(new Date(card.expected))}</dd></>}
        <dt>{card.waiting ? "Earliest review" : lost ? "Available since" : "Eligibility verified"}</dt>
        <dd>{reviewTime.format(new Date(card.reviewAt))} ET</dd>
        <dt>Next step</dt>
        <dd>{card.waiting ? "Wait for the eligibility check before review."
          : card.upcoming ? "Wait for the planning window to open."
          : lost ? "Check the recorded decision and any agreed follow-up date."
          : "Review event feedback and organizer preferences."} No outreach is authorized.</dd>
      </dl>
      {!card.upcoming && !card.waiting && card.preview && <Preview key={card.preview} token={card.preview} />}
    </details>
  );
}

function ResearchOutlook({ research }) {
  const { ready, dated, timing, role, hold, identity, nextDate } = research;
  return (
    <section className={styles.outlook} aria-labelledby="brief-research-title">
      <header>
        <h3 id="brief-research-title"><Search size={18} aria-hidden />Prospect research</h3>
        <a href="/office/prospect-research">Open research priorities →</a>
      </header>
      {!ready ? <p role="alert">Research priorities unavailable. The saved searches could not be verified for this brief.</p> : <>
        <p>Saved searches can overlap with open reviews above. These counts stay separate from today’s totals.</p>
        <dl className={styles.periods}>
          <div><dt>Dated activity</dt><dd>{dated}</dd></div>
          <div><dt>Verify timing</dt><dd>{timing}</dd></div>
          <div><dt>Verify role</dt><dd>{role}</dd></div>
          <div><dt>Verify identity</dt><dd>{identity}</dd></div>
          <div><dt>On hold</dt><dd>{hold}</dd></div>
        </dl>
        <p className={styles.clues}>{nextDate
          ? <>Next event · <time dateTime={nextDate}>{day.format(new Date(nextDate))}</time>. Check who organizes it and whether planning is still open.</>
          : timing ? "Check company announcements for upcoming events."
          : role ? "Confirm who organizes employee events."
          : identity ? "Verify the employer, domain and current role."
          : hold ? "Resolve the evidence on hold before prioritizing anyone."
          : "No research steps are due in these searches."} Research only · no outreach.</p>
      </>}
    </section>
  );
}

function CalendarOutlook({ calendar }) {
  const upcoming = calendar.ready && calendar.upcoming.reduce((sum, n) => sum + n, 0);
  return (
    <section className={styles.outlook} aria-labelledby="brief-calendar-title">
      <header>
        <h3 id="brief-calendar-title"><CalendarClock size={18} aria-hidden />Opportunity Calendar</h3>
        <a href="/office/retention#calendar-title">Open full calendar →</a>
      </header>
      {!calendar.ready ? <p role="alert">Calendar unavailable. Previous customer and closed-lost reviews could not be verified.</p> : <>
        <p>Customer reviews due now appear in today’s priorities. Future windows and closed-lost reviews stay separate.</p>
        <dl className={styles.periods}>
          <div><dt>Closed-lost due</dt><dd>{calendar.lostTotal}</dd></div>
          {calendar.upcoming.map((count, i) => <div key={bands[i + 1]}><dt>{bands[i + 1]}</dt><dd>{count}</dd></div>)}
        </dl>
        {calendar.lostTotal > 0 && <>
          <h4>Closed-lost reviews due · {calendar.lostTotal}</h4>
          {calendar.losses.map((card, i) => <CalendarReview card={card} key={i} />)}
          {calendar.lostTotal > calendar.losses.length && <p>Showing the first {calendar.losses.length} of {calendar.lostTotal}.</p>}
        </>}
        {upcoming > 0 && <>
          <h4>Upcoming windows · {upcoming}</h4>
          {calendar.next.map((card, i) => <CalendarReview card={card} key={i} />)}
          {upcoming > calendar.next.length && <p>Showing the first {calendar.next.length} of {upcoming}.</p>}
        </>}
        {calendar.clues !== undefined && <p className={styles.clues}>
          {calendar.clues === null ? "Previous Inquiry timing unavailable." :
            <>Previous Inquiries · {calendar.clues} seasonal {calendar.clues === 1 ? "clue" : "clues"} · Context only. Excluded from review totals.</>}
        </p>}
      </>}
    </section>
  );
}

// Selection and expansion stay local. Only the optional private preview
// requests a fresh read after an explicit click.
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
  const calendarReviews = active.key === "previous" && brief.calendar;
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
                <span>{label}</span><strong style={{color}}>{section.total ?? "Unavailable"}</strong>
              </button>
            );
          })}
        </div>
        <div className={styles.content} id="sales-brief-details" key={active.key}>
          <h3 aria-live="polite">{title} · {active.total ?? "Unavailable"}</h3>
          {active.total === null ? <p>Customer review dates could not be verified.</p> : <>
            <p>{calendarReviews ? "Verified Teamtastic customers with a review window open now." : description}</p>
            {active.total > active.cards.length && <p>Showing the first {active.cards.length} of {active.total}.</p>}
            {!active.total && <p className={styles.empty}>No matching records in this category.</p>}
            {active.cards.map((card, index) => calendarReviews
              ? <CalendarReview key={index} card={card} first={index === 0} />
              : <Opportunity key={index} card={card} asOf={brief.asOf} first={index === 0} />)}
          </>}
        </div>
      </div>
      {brief.calendar && <CalendarOutlook calendar={brief.calendar} />}
      {brief.research && <ResearchOutlook research={brief.research} />}
      <footer className={styles.note}>
        {!brief.mailboxCurrent && <strong>Gmail sync is incomplete or out of date. </strong>}
        Replies sent directly in Gmail may be missing. Check the thread before following up.
      </footer>
    </section>
  );
}
