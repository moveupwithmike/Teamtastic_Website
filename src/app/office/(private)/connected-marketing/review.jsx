import { FileText, MousePointerClick } from "lucide-react";
import ArticleEditor from "./article-editor";
import styles from "./report.module.css";

const date = new Intl.DateTimeFormat("en-US", { dateStyle:"medium", timeZone:"UTC" });
const day = iso => date.format(new Date(iso));
const rate = (n,d) => d ? n + " / " + d + " · " + (100*n/d).toFixed(1) + "%" : "—";

export function ArticleReview({ source }) {
  if (!source) return null;
  return <section className={styles.panel} aria-labelledby="article-title">
    <h3 id="article-title"><FileText size={20} aria-hidden /> Article previews</h3>
    {!source.ready ? <p role="alert">Article approval could not be verified. Previews are unavailable.</p> : <>
      <p>Up to five recent approvals. Edit a local example below. Changes disappear on reload. Every channel requires its own approval before publishing.</p>
      {source.held > 0 && <p className={styles.warning}>Held for verification · {source.held}. Check the approval, canonical page and published copy.</p>}
      {!source.articles.length && <p className={styles.notice}>No approved articles with matching published copy are available.</p>}
      {source.articles.map(article => <details key={article.version} className={styles.group}>
        <summary><span><small>{article.path}</small><strong>{article.title}</strong></span><span>3 channels</span></summary>
        <ArticleEditor channels={article.channels} />
      </details>)}
    </>}
  </section>;
}

/** @type {Array<[string, (facts: any) => string | number]>} */
const measures = [
  ["Search clicks / impressions", f => f.search ? rate(f.search.clicks,f.search.impressions) : "—"],
  ["Average search position", f => f.search?.position?.toFixed(1) || "—"],
  ["Page sessions", f => f.visits],
  ["Button clicks / sessions", f => rate(f.actions,f.visits)],
  ["Completed forms / attempts", f => rate(f.completions,f.attempts)],
  ["Verified entry inquiries", f => f.inquiries],
  ["Inquiries scoring 60+", f => f.scored],
  ["Inquiries with an appointment", f => f.booked],
  ["Inquiries with a verified payment", f => f.paid],
];

function PageReview({ page }) {
  return <details className={styles.group}>
    <summary><span><small>{page.prompts.length ? "Review suggested" : "Observed activity"}</small>
      <strong>{page.path}</strong></span>
      <span>{page.facts.visits} sessions</span>
    </summary>
    <div className={styles.variant}>
      {page.prompts.length ? page.prompts.map(text => <p className={styles.notice} key={text}>{text}</p>)
        : <p>No review threshold reached. Low volume limits conclusions.</p>}
      <table className={styles.comparison}>
        <caption>Evidence for {page.path}</caption>
        <thead><tr><th scope="col">Measure</th><th scope="col">Latest</th><th scope="col">Prior</th></tr></thead>
        <tbody>{measures.map(([name,format]) => <tr key={name}>
          <th scope="row">{name}</th><td>{format(page.facts)}</td><td>{page.before ? format(page.before) : "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>;
}

export function ConversionReview({ review }) {
  if (!review) return null;
  return <section className={styles.panel} aria-labelledby="conversion-title">
    <h3 id="conversion-title"><MousePointerClick size={20} aria-hidden /> Page conversion review</h3>
    {!review.ready ? <p role="alert">Page comparison unavailable. Check the latest Search Console snapshot and verified sales data.</p> : <>
      <p>Latest · {day(review.first)} – {day(review.last)} · Pacific time</p>
      <p>{review.prior ? "Prior · " + review.prior.map(day).join(" – ") : "No matching prior window."}</p>
      <p>Search clicks cover Google. Sessions reflect tracked browser activity on the same page. Verified inquiries use the original entry page across all sources. A dash means missing evidence or no denominator.</p>
      <p className={styles.notice}>Pages flagged for review · {review.pages.filter(page => page.prompts.length).length} of {review.pages.length}. Suggestions require review and testing before any website change.</p>
      {review.pages.map(page => <PageReview page={page} key={page.path} />)}
      {(review.omitted > 0 || review.priorOnly > 0) && <p>Outside the public sitemap · {review.omitted} rows. Pages seen only in the prior window · {review.priorOnly}.</p>}
      <p>Review guide · under 1% clicks from 100+ impressions, no inquiries or under 2% tracked button use from 50+ sessions, or under 70% completion from 10+ attempts. These thresholds flag pages for investigation.</p>
    </>}
  </section>;
}
