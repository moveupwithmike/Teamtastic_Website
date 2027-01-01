import { CalendarDays, LockKeyhole, Archive } from "lucide-react";
import styles from "./opportunity-calendar.module.css";

const bands = ["Due or overdue", "Next 30 days", "31–60 days", "61–90 days", "Beyond 90 days"];
const rules = {
  holiday: "Corporate holiday", largeHoliday: "Large holiday event", retreat: "Retreat or offsite",
  appreciation: "Employee appreciation", reunion: "Family reunion", annual: "Annual event", quarterly: "Quarterly event",
};
const reasons = {
  contact: "Contact restrictions", payment: "Payment or event status", activity: "Other activity",
  concern: "Unresolved issue", loss: "Prior decision", evidence: "Evidence changed", processor: "Verification pending",
  duplicate: "Duplicate opportunity", conflict: "Conflicting evidence", deferred: "Postponed",
  declined: "Declined invitation", date_or_zone: "Date or time zone needs review", timezone: "Time zone needs review",
};
const civil = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const monthTitle = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const eastern = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });
const date = day => civil.format(new Date(day));

function Horizon({ counts, entries }) {
  return (
    <ol aria-label="Review periods" className={styles.bands}>
      {bands.map((label, i) => {
        const index = entries.findIndex(entry => entry.band === i);
        const content = <><strong>{counts[i]}</strong><span>{label}</span></>;
        return <li key={label}>{index < 0 ? <div>{content}</div> :
          <a href={"#review-" + index}>{content}</a>}</li>;
      })}
    </ol>
  );
}

function Month({ name, entries, today }) {
  const first = new Date(name + "-01");
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const starts = new Map();
  for (const entry of entries) {
    if (!starts.has(entry.day)) starts.set(entry.day, entry.anchor);
  }
  return (
    <div className={styles.month}>
      <h5>{monthTitle.format(first)}</h5>
      <div className={styles.grid}>
        {["Su","Mo","Tu","We","Th","Fr","Sa"].map(d => <small key={d} aria-hidden>{d}</small>)}
        {Array.from({ length: first.getUTCDay() }, (_, i) => <span key={"gap" + i} />)}
        {Array.from({ length: last }, (_, i) => {
          const day = name + "-" + String(i + 1).padStart(2, "0");
          return <span key={day} aria-current={day === today ? "date" : undefined}>
            {starts.has(day) ? <a href={"#" + starts.get(day)} aria-label={"View " + date(day)}>{i + 1}</a> : i + 1}
          </span>;
        })}
      </div>
    </div>
  );
}

function Entry({ entry, today }) {
  const { kind, planning, day } = entry;
  const archive = kind === "archive";
  const lost = kind === "lost";
  const title = archive ? "Holiday inquiry" : lost ? "Closed-lost review"
    : planning ? rules[planning.rule] : "Customer review";
  const status = archive ? "Context only" : entry.band === 0
    ? planning ? "Window open" : day < today ? "Overdue" : "Due today"
    : day === today ? "Later today" : "Upcoming";
  return (
    <details id={entry.anchor} className={styles.entry}>
      <summary>
        <span>
          <span className={styles.dates}><time dateTime={day}>{date(day)}</time>
            {planning && <> – <time dateTime={planning.through}>{date(planning.through)}</time></>}</span>
          <strong>{entry.company || entry.person || "Name unavailable"}</strong>
          <small>{title} · {entry.confidence} confidence</small>
        </span>
        <span className={styles.status}>{status}</span>
      </summary>
      <div className={styles.detail}>
        <p>{entry.explanation}</p>
        <dl>
          {entry.company && entry.person && <div><dt>Contact</dt><dd>{entry.person}</dd></div>}
          {entry.interest && <div><dt>Package</dt><dd>{entry.interest}</dd></div>}
          {entry.date && <div><dt>Prior event · local date</dt><dd>{date(entry.date)}</dd></div>}
          {entry.leadDays != null && <div><dt>Last planning lead time</dt><dd>{entry.leadDays} {entry.leadDays === 1 ? "day" : "days"}</dd></div>}
          {entry.anniversary && <div><dt>First anniversary</dt><dd>{date(entry.anniversary)}</dd></div>}
          {planning && <div><dt>{archive ? "Season reference" : "Estimated event date"}</dt><dd>{date(planning.expected)}</dd></div>}
          {!archive && <div><dt>{entry.state === "waiting" ? "Earliest review" : "Review available since"}</dt>
            <dd>{eastern.format(new Date(entry.reviewAt))} ET</dd></div>}
        </dl>
        {!archive && <p>{entry.state === "waiting" ? "Wait for eligibility to be verified."
          : lost ? "Review the original decision and any agreed follow-up date."
          : "Check the last event’s feedback and the organizer’s preferences."}</p>}
      </div>
    </details>
  );
}

function Agenda({ entries, today, archive = false }) {
  const months = new Map();
  entries.forEach((entry, i) => {
    const key = entry.day.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push({ ...entry, anchor: (archive ? "clue-" : "review-") + i });
  });
  return Array.from(months, ([name, items]) => (
    <div key={name} className={styles.spread}>
      <Month name={name} entries={items} today={today} />
      <div>{items.map(entry => <Entry key={entry.anchor} entry={entry} today={today} />)}</div>
    </div>
  ));
}

function Exclusions({ rows }) {
  if (!rows.length) return null;
  return (
    <div className={styles.excluded}>
      <span><LockKeyhole size={14} aria-hidden />Off calendar</span>
      {rows.map(row => <span key={row.reason}>{reasons[row.reason]} ({row.total})</span>)}
    </div>
  );
}

export default function OpportunityCalendar({ calendar }) {
  if (!calendar) return null;
  const { ready, today, entries, archive } = calendar;
  return (
    <section className={styles.surface} aria-labelledby="calendar-title">
      <header><h3 id="calendar-title"><CalendarDays size={21} aria-hidden />Opportunity Calendar</h3>
        {ready && <span>As of {date(today)} ET</span>}</header>
      {!ready ? <p role="alert">Calendar unavailable. Review dates could not be verified.</p> : <>
        <p>Each opportunity appears once, by planning window or review date. Highlighted days mark the start.</p>
        <Horizon counts={calendar.counts} entries={entries} />
        {!entries.length ? <p className={styles.empty}>No verified customer or closed-lost reviews on the calendar.</p>
          : <Agenda entries={entries} today={today} />}
        <Exclusions rows={calendar.excluded} />
        {archive !== undefined && <section className={styles.archive} aria-labelledby="clues-title">
          <h4 id="clues-title"><Archive size={17} aria-hidden />Previous Inquiries · Seasonal clues</h4>
          {archive === null ? <p role="alert">Inquiry timing unavailable.</p> : <>
            <p>These estimates come from earlier requests. They stay outside customer and review counts. No outreach is authorized.</p>
            {archive.entries.length ? <Agenda entries={archive.entries} today={today} archive /> :
              <p>No seasonal windows to show.</p>}
            <Exclusions rows={archive.excluded} />
          </>}
        </section>}
      </>}
    </section>
  );
}
