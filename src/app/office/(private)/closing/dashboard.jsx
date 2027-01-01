import { LockKeyhole, FileText, CircleDollarSign, ClipboardCheck, Clock3 } from "lucide-react";
import styles from "./closing.module.css";

const reasons = {
  reconcile_payment:["Check payments","Check the payment request, settled receipts and any refunds before quoting a balance."],
  reconcile_delivery:["Check delivery","Verify the delivery receipt and CRM history. Do not resend."],
  identity_conflict:["Check identity","Resolve the organizer, lead, deal and proposal links before relying on this record."],
  review_reply:["Incoming reply","Review the conversation before deciding whether the proposal still applies."],
  verify_inbox:["Mailbox out of date","Confirm recent replies before reviewing a decision."],
  refresh_revision:["Check version","Resolve conflicting proposals or payment requests and verify the latest revision."],
  verify_amount:["Check payment terms","Match the quoted total, amount due, currency and expiration to the payment request."],
  expired:["Quote expired","Recheck availability and pricing before preparing a new offer."],
  decision_overdue:["Decision overdue","Check for a reply or revised decision date."],
  expires_today:["Expires today","Review the offer and replies before the end of the UTC day."],
  decision_today:["Decision today","Check the agreed timeline and replies."],
  verify_capacity:["Check availability","Match the event, host hold, lead, time zone, start and duration before relying on availability."],
  verify_price:["Verify quote","Confirm owner approval, organizer, package and current pricing."],
  prepare_quote:["No current quote","Verify the event requirements, capacity and pricing with the organizer’s request."],
  approved:["Approved internally","Confirm delivery status. Internal approval alone cannot establish delivery."],
  awaiting_decision:["Awaiting decision","Review the latest conversation and agreed decision date."],
  deposit_received:["Deposit received","Reconcile the remaining balance and event arrangements separately."],
  paid:["Paid in full","Check final event arrangements. Payment alone does not confirm an event."],
};
const day = value => new Date(value).toLocaleDateString("en-US",{dateStyle:"medium",timeZone:"UTC"});
const decisions = ["expires_today","decision_today","awaiting_decision"];
const payments = ["paid","deposit_received"];

function ConfirmationReview({item}) {
  return <details className={styles.checklist}>
    <summary>Agreement &amp; event confirmation review</summary>
    <dl>
      <dt>Agreement</dt><dd>{item.agreement}</dd>
      <dt>Scope</dt><dd>{item.scope || "Verify package"} · {item.window?.guests ? item.window.guests+" guests" : "Check headcount"}</dd>
      <dt>Schedule</dt><dd>{item.window ? item.window.when+" · "+item.window.minutes+" minutes" : "Verify date, time zone and duration"}</dd>
      <dt>Host</dt><dd>{item.window?.status==="confirmed" ? "Host hold confirmed. Reconfirm staffing." : "Verify the assigned host and a confirmed hold."}</dd>
      <dt>Payment</dt><dd>{item.remaining ? item.remaining+" USD remaining on the quoted total" : "Check receipts, refunds and terms before quoting a balance."}</dd>
      <dt>Logistics</dt><dd>Verify the organizer, platform, access, custom content and day-of contact.</dd>
    </dl>
    <p>Owner review required. No agreement has been accepted or event confirmed here.</p>
  </details>;
}

function Card({ item, first }) {
  const [reason, next] = reasons[item.queue];
  return <details className={styles.card} open={first}>
    <summary>
      <div><strong>{[item.company,item.first].filter(Boolean).join(" · ") || "Record requires verification"}</strong>
        <p>{item.scope || "Package unverified"}{item.deadline && " · Earliest deadline " + day(item.deadline)}</p>
      </div>
      <span>{reason}</span>
    </summary>
    <div className={styles.body}>
      <p className={styles.guidance}>{next}</p>
      <dl>
        <dt>Proposal</dt><dd>{item.state?.replaceAll("_"," ") || "None on file"}</dd>
        {item.decision && <><dt>Decision</dt><dd>{day(item.decision)}</dd></>}
        {item.expires && <><dt>Quote expires</dt><dd>{day(item.expires)} · End of day UTC</dd></>}
        {item.total && <><dt>Quoted total</dt><dd>{item.total} USD</dd></>}
        {item.due && <><dt>{item.kind==="deposit" ? "Deposit terms" : "Full payment terms"}</dt><dd>{item.due} USD</dd></>}
        {item.paid && <><dt>Verified receipts</dt><dd>{item.paid} USD</dd></>}
        {item.remaining && <><dt>Quoted balance</dt><dd>{item.remaining} USD</dd></>}
        {item.window && <><dt>Proposed event</dt><dd>{item.window.when} · {item.window.minutes} minutes</dd>
          <dt>Capacity hold</dt><dd>{item.window.status}{item.window.until && " through " + item.window.until}</dd></>}
      </dl>
      {item.agreement && <ConfirmationReview item={item}/>}
      {item.history.length>0 && <details className={styles.history}>
        <summary>Previous quotes · {item.history.length} of {item.versions-1}</summary>
        {item.history.map((h,i)=><p key={i}>{day(h.at)} · {h.state.replaceAll("_"," ")}</p>)}
      </details>}
      {item.preview && <section className={styles.preview}>
        <h4><FileText size={17} aria-hidden /> Internal proposal preview</h4>
        <p>For owner review only. No payment link, reservation or message was created.</p>
        <div>{item.preview}</div>
      </section>}
    </div>
  </details>;
}

export default function ClosingDashboard({ review }) {
  const cards = review.ready ? review.cards : [];
  const groups = [
    {label:"Needs review",Icon:ClipboardCheck,items:cards.filter(c=>!decisions.includes(c.queue) && !payments.includes(c.queue))},
    {label:"Customer decisions",Icon:Clock3,items:cards.filter(c=>decisions.includes(c.queue))},
    {label:"Verified payments",Icon:CircleDollarSign,items:cards.filter(c=>payments.includes(c.queue))},
  ];
  return <section className={styles.page+" ph-mask ph-no-capture"} aria-labelledby="closing-heading">
    <header><div><small>Eddy · Sales review</small><h2 id="closing-heading">Proposals &amp; closing</h2></div>
      <span><LockKeyhole size={15} aria-hidden /> Read only · Outreach off</span></header>
    {!review.ready ? <p role="alert">Closing review unavailable. The proposal and payment evidence could not be verified.</p> : <>
      <p>As of {new Date(review.asOf).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/New_York"})} ET · One entry per verified deal</p>
      {!review.mailboxCurrent && <p role="alert">Mailbox sync is incomplete or out of date. Check replies before relying on deadlines.</p>}
      <div className={styles.metrics}>{groups.map(({label,Icon,items})=><div key={label}>
        <Icon size={20} aria-hidden /><strong>{items.length}</strong>{label}
      </div>)}</div>
      {!review.cards.length && <p className={styles.empty}>No eligible deals to review. Previous Inquiries and Warm Prospects stay separate.</p>}
      {groups.map(({label,items})=>items.length>0 && <section className={styles.group} key={label}>
        <h3>{label}</h3>
        {items.map((item,i)=><Card key={i} item={item} first={i===0}/>)}
      </section>)}
    </>}
  </section>;
}
