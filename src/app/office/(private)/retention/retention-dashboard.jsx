import Link from "next/link";
import { CalendarClock, CirclePause, History, RefreshCcw, ShieldCheck } from "lucide-react";
import OpportunityCalendar from "./opportunity-calendar";
import styles from "./retention.module.css";

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });
const snapshot = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });
const reasons = {
  legacy: "Older record without verified booking evidence",
  evidence: "Customer, event or payment evidence changed",
  contact: "Contact identity, preferences or classification needs review",
  payment: "Payment, refund or event status needs review",
  activity: "Another booking, negotiation or follow-up takes priority",
  concern: "Existing game follow-up or unresolved service issue",
  loss: "Prior decision or payment history needs review",
  duplicate: "More than one opportunity for the same person",
  processor: "Waiting for the scheduled verification check",
};
const metrics = /** @type {const} */ ([
  ["customer", "Customer reviews", RefreshCcw],
  ["lost", "Closed-lost reviews", History],
  ["waiting", "In waiting period", CalendarClock],
  ["held", "On hold", CirclePause],
]);

function Opportunity({ card, days }) {
  const paid = card.kind === "customer";
  return (
    <details className={styles.record}>
      <summary>
        <span><strong>{card.company || card.person || "Name unavailable"}</strong>
          <small>{paid ? "Verified customer" : "Closed-lost opportunity"}{card.interest && " · " + card.interest}</small>
        </span>
        <span>Review due {date.format(new Date(card.due))}</span>
      </summary>
      <dl>
        <div><dt>Contact</dt><dd>{card.person || "Name unavailable"}</dd></div>
        <div><dt>{paid ? "Event completed" : "Deal closed"}</dt><dd>{date.format(new Date(card.happened))}</dd></div>
        <div><dt>Why now</dt><dd>{paid ? "Payment and completion verified. The 90-day wait has passed." :
          "The " + days + "-day wait has passed. No sale is attributed to this opportunity."}</dd></div>
        <div><dt>Internal review</dt><dd>{paid ? "Check organizer feedback and the latest conversation before considering another event." :
          "Check the original decision and any agreed follow-up date. Respect prior declines."}</dd></div>
      </dl>
      <p>Contact permission has not been established by this review. Check the Opportunity Calendar for timing.</p>
    </details>
  );
}

export default function RetentionDashboard({ review, calendar }) {
  return (
    <section className={styles.page} aria-labelledby="retention-title">
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>Eddy · Internal review</p>
          <h2 id="retention-title">Retention &amp; Reactivation</h2>
          <p>Review past business and missed opportunities without changing the sales pipeline.</p>
        </div>
        <span className={styles.seal}><ShieldCheck size={17} aria-hidden />Read only · No outreach</span>
      </header>
      {!review.ready ? <p role="alert">Retention data unavailable. No review counts can be verified.</p> : <>
        <div className={styles.metrics}>
          {metrics.map(([key, label, Icon]) => (
            <div key={key}><Icon size={19} aria-hidden /><strong>{review.totals[key]}</strong><span>{label}</span></div>
          ))}
        </div>
        <OpportunityCalendar calendar={calendar} />
        <div className={styles.columns}>
          <div className={styles.panel}>
            <h3>Ready for internal review</h3>
            <p>As of {snapshot.format(new Date(review.asOf))} ET</p>
            {!review.cards.length && <div className={styles.empty}>
              <CalendarClock size={28} aria-hidden />
              <strong>No reviews due</strong>
              <p>Completed, paid Teamtastic events require a 90-day wait. Closed-lost deals have a separate {review.lostDays}-day review window.</p>
            </div>}
            {review.cards.map((card, i) => <Opportunity card={card} days={review.lostDays} key={i} />)}
            {review.cards.length < review.totals.customer + review.totals.lost && <p>Showing the 50 oldest reviews.</p>}
          </div>
          <aside>
            <div className={styles.panel}>
              <h3>Why records are held</h3>
              {!review.holds.length && <p>No holds in the current review pool.</p>}
              {review.holds.map(({ kind, decision, total }) => (
                <div className={styles.reason} key={kind + decision}>
                  <span><small>{kind === "customer" ? "Rebooking record" : "Closed-lost deal"}</small>{reasons[decision]}</span>
                  <strong>{total}</strong>
                </div>
              ))}
            </div>
            {review.archive !== undefined && <div className={styles.panel}>
              <h3>Previous Inquiries</h3>
              {review.archive === null ? <p role="alert">Archive count unavailable.</p> :
                <p>{review.archive} archived · No customer or quote status inferred.</p>}
              <Link href="/office/previous-inquiries" prefetch={false}>Review inquiry histories →</Link>
            </div>}
            <p>Warm Prospects come from events hosted for other providers. They stay outside Teamtastic retention.</p>
          </aside>
        </div>
      </>}
    </section>
  );
}
