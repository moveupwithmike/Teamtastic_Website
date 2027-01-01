import { Building2, CalendarDays, LockKeyhole, Search, Users } from "lucide-react";
import styles from "./research.module.css";

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const day = value => date.format(new Date(value));
const stages = { discovery: "Discovery only", enriched: "Enriched", no_match: "No match" };
const roles = { events: "Event-related role", people: "People or workplace role", unknown: "Role fit unclear" };
const review = { open: "Review open", in_progress: "Review in progress", completed: "Review completed" };
const reasons = {
  none: "No saved company announcement.",
  identity: "Company identity needs verification before matching news.",
  stale: "Only older or expired evidence is available.",
  ambiguous: "Company or event information conflicts or needs review.",
  unverified: "Source, timing or independent review is missing.",
  negative: "Potentially adverse news. Hold for review.",
};

function Evidence({ evidence }) {
  if (evidence.state !== "current") return <p>{reasons[evidence.state]}</p>;
  return evidence.items.map(item => (
    <div className={styles.signal} key={item.url}>
      <strong>{item.title}</strong>
      <p>Published {day(item.published)} · Event {day(item.event)} · Recheck by {day(item.expires)}</p>
      <span>{item.url}</span>
    </div>
  ));
}

function Company({ group }) {
  const { company, match, people, evidence } = group;
  return (
    <details className={styles.group}>
      <summary>
        <div>
          <h3>{company}</h3>
          <p>{people.length} {people.length === 1 ? "candidate" : "candidates"} · {match
            ? match.domain + " · " + match.size.toLocaleString("en-US") + " employees"
            : "Company details unverified"}</p>
        </div>
        <span className={styles.tag}>{evidence.state === "current" ? "Dated activity" :
          evidence.state === "identity" ? "Check identity" : "Timing on hold"}</span>
      </summary>
      <div className={styles.people}>
        {people.map((person, i) => <div className={styles.person} key={i}>
          <div><strong>{person.first}</strong><p>{person.role || "Title unavailable"}</p></div>
          <div><span>{roles[person.fit]}</span><p>Apollo search · {day(person.searchDate)}</p></div>
          <div><span>{stages[person.stage]}</span>
            <p>{person.review ? review[person.review] : person.stage === "no_match" ?
              "No verified match returned" : "Identity unconfirmed"}</p></div>
        </div>)}
        <div className={styles.timing}>
          <h4><CalendarDays size={16} aria-hidden />Company timing</h4>
          <Evidence evidence={evidence} />
          {match && <small>Company evidence applies only to verified matches. It does not establish buying interest.</small>}
        </div>
      </div>
    </details>
  );
}

export default function ResearchDashboard({ snapshot }) {
  const { ready, asOf, count, totals, searches, companies } = snapshot;
  return (
    <section className={styles.page + " ph-no-capture ph-mask"} aria-labelledby="research-heading">
      <header>
        <div><small>Eddy · Saved Apollo searches</small><h2 id="research-heading">Prospect research</h2></div>
        <span className={styles.pill}><LockKeyhole size={15} aria-hidden />Read only · Outreach off</span>
      </header>
      {!ready ? <p role="alert">Research unavailable. The saved searches or their records could not be verified.</p> : <>
        <div className={styles.metrics}>
          {[[Users, count, "Saved candidates"], [Building2, companies.length, "Company names shown"],
            [Search, totals.enriched, "Enriched for review"], [CalendarDays,
              companies.filter(c => c.evidence.state === "current").length, "Companies with dated activity"]]
            .map(([Icon, number, title]) => <div key={String(title)}>
              <Icon size={19} aria-hidden /><strong>{number}</strong><span>{title}</span>
            </div>)}
        </div>
        <div className={styles.searches}>
          <strong>Search history</strong>
          {searches.map((s,i) => <span key={i}>{day(s.date)} · {s.count} saved</span>)}
          <small>As of {day(asOf)} UTC</small>
        </div>
        <div className={styles.legend}>
          <p>{totals.discovery} discovery only · {totals.no_match} without a match · {totals.enriched} enriched · {totals.held} withheld</p>
          <p>These candidates stay outside the sales pipeline. Similar company names are grouped for review. Each person keeps their own verification status.</p>
          {totals.held > 0 && <p>Restricted or conflicting records are counted without showing personal details.</p>}
        </div>
        <div className={styles.groups}>
          {companies.map(group => <Company key={group.company} group={group} />)}
          {!companies.length && <p>No company groups available for review.</p>}
        </div>
      </>}
    </section>
  );
}
