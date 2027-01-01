import { LockKeyhole, Layers3, ChartNoAxesCombined } from "lucide-react";
import styles from "./report.module.css";

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const day = iso => date.format(new Date(iso));
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const labels = { linkedin: "LinkedIn", newsletter: "Newsletter", partner: "Partner", x: "X",
  instagram: "Instagram", facebook: "Facebook", reddit: "Reddit", community: "Community" };

function Stats({ pairs }) {
  return <dl className={styles.stats}>{pairs.map(([label,value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Performance({ data }) {
  return <Stats pairs={[
    ["Landing sessions", data.visits], ["Engaged sessions", data.engaged],
    ["Form attempts¹", data.attempts], ["Form captures", data.captures],
    ["Verified inquiries", data.verified], ["Lead score 60+", data.scored],
    ["Appointments", data.appointments], ["Paid deals", data.paidDeals],
    ["Deposit payments", data.deposits], ["Verified payments", usd.format(data.cents/100)],
  ]} />;
}

function Variant({ item }) {
  const issue = item.collision ? "Tracking key shared by multiple records"
    : !item.valid ? "Check destination and tracking fields"
    : !item.linked ? "Tracked link missing from final copy" : null;
  return <div className={styles.variant}>
    <div className={styles.line}>
      <strong>{item.title || "Untitled"}</strong>
      <span>{item.status.replaceAll("_", " ")} · v{item.version}</span>
    </div>
    <p>{day(item.created)} · {item.campaign || "Check campaign"}</p>
    {item.stale && <p className={styles.warning}>Review seasonal timing before reuse.</p>}
    {issue ? <p className={styles.warning}>{issue}</p> : <small>Unique tracked link included</small>}
    {item.previewKey && <p>Proposed tracking key · <code>{item.previewKey}</code></p>}
    {item.metrics ? <>
      <p>{item.metrics.days ? item.metrics.days + " days with saved snapshots" : "No saved daily snapshots"} · Direct records below</p>
      <Performance data={item.metrics} />
    </> : item.status === "published" && <p>Attribution unavailable. Check publication date and link.</p>}
  </div>;
}

export default function MarketingReport({ report, children = null }) {
  return <section className={styles.report + " ph-no-capture ph-mask"} aria-labelledby="marketing-heading">
    <header className={styles.line}>
      <div><small>Eddy · Marketing</small><h2 id="marketing-heading">Connected marketing</h2></div>
      <span className={styles.badge}><LockKeyhole size={15} aria-hidden /> Read only</span>
    </header>
    {!report.ready ? <p role="alert">Marketing evidence unavailable. The inventory and outcomes could not be verified.</p> : <>
      <Stats pairs={[["Saved records", report.inventory], ["Drafts", report.drafts], ["Distinct messages", report.rows.length],
        ["Repeat copies", report.inventory-report.rows.length], ["Links to check", report.missing]]} />
      <section className={styles.panel}>
        <h3><ChartNoAxesCombined aria-hidden size={20} /> From post to payment</h3>
        <p>{day(report.since)} – {day(Date.parse(report.until)-86400000)} · 28 complete days in UTC</p>
        {report.measured ? <>
          <p>{report.measured} eligible published items · {report.snapshots} with daily snapshots</p>
          <Performance data={report.totals} />
          <p>¹ Attempts count sessions. Sessions count once per post. Captures count submission IDs. Sales require verified CRM records. Payments exclude refund cases and ambiguous matches.</p>
        </> : <p className={styles.notice}>No published items with verifiable tracking in this window. Performance is unmeasured.</p>}
        <p>Of {report.verified} verified inquiries across all sources, <strong>{report.unattributed}</strong> had no matching post.</p>
        {report.collisions > 0 && <p className={styles.warning}>{report.collisions} items share tracking keys and are excluded.</p>}
      </section>
      {children}
      <section className={styles.list}>
        <h3><Layers3 size={20} aria-hidden /> Message inventory</h3>
        <p>Grouped by channel, destination and copy. Review repeated messages first. Proposed keys are previews only.</p>
        {!report.rows.length && <p>No saved messages.</p>}
        {report.rows.map((row,i) => <details className={styles.group} key={i}>
          <summary>
            <span><small>{labels[row.channel]}</small><strong>{row.title || "Untitled"}</strong></span>
            <span>{row.variants.length} {row.variants.length === 1 ? "version" : "versions"}</span>
          </summary>
          <div className={styles.copy}>
            <small>{row.target || "Unverified destination"}</small>
            <p>{row.copy || "No copy available"}</p>
          </div>
          {row.variants.map((item,j) => <Variant item={item} key={j}/>)}
        </details>)}
      </section>
    </>}
  </section>;
}
