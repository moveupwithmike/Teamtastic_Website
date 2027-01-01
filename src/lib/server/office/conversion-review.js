import "server-only";
import { canSeeMarketing } from "./connected-marketing";
import { searchKnownPaths } from "./search-pages";
import { searchSnapshotIsStale, searchWindow } from "./search-console";

const day = 86400000;
const approvedPaths = new Set(searchKnownPaths);
const fields = ["visits","actions","attempts","completions","inquiries","scored","booked","paid"];

function check(ok) {
  if (!ok) throw Error("Invalid conversion evidence");
}

function count(value) {
  check(Number.isSafeInteger(value) && value >= 0);
  return value;
}

function evidence(row) {
  const facts = Object.fromEntries(fields.map(key => [key, count(row[key])]));
  check(facts.actions <= facts.visits && facts.attempts <= facts.visits && facts.completions <= facts.attempts);
  check(facts.booked <= facts.inquiries && facts.scored <= facts.inquiries && facts.paid <= facts.inquiries);
  if (row.clicks === null && row.impressions === null && row.position === null) return { ...facts, search:null };
  const clicks = count(row.clicks), impressions = count(row.impressions);
  check(clicks <= impressions && Number.isFinite(row.position) && row.position >= 0);
  return { ...facts, search: { clicks, impressions, position: row.position } };
}

// Review thresholds are triage heuristics. They never authorize a change.
function recommendations(facts) {
  const prompts = [];
  if (facts.attempts >= 10 && facts.completions / facts.attempts < 0.7) {
    prompts.push("Review the form. Check validation errors and whether successful submissions are tracked before testing a shorter form.");
  }
  if (facts.search?.impressions >= 100 && facts.search.clicks / facts.search.impressions < 0.01) {
    prompts.push("Review search visibility. Compare query intent and ranking position with the page title and description before proposing new wording.");
  }
  if (facts.visits >= 50 && facts.inquiries === 0) {
    prompts.push("Review the entry page. Check the offer, path to the inquiry form and first-touch attribution.");
  }
  if (facts.visits >= 50 && facts.actions / facts.visits < 0.02) {
    prompts.push("Check whether a pricing, deposit or booking button is present and tracked before testing its label or placement.");
  }
  return prompts;
}

function readConversion(data) {
  check(data?.version === 1 && Array.isArray(data.rows) && data.rows.length <= 600 && typeof data.prior === "boolean");
  const asOf = Date.parse(data.asOf);
  check(Math.abs(Date.now()-asOf) <= 60000 && !searchSnapshotIsStale(data.sourceAt));
  const start = Date.parse(data.first);
  check(searchWindow(new Date(data.sourceAt)).startDate === data.first);
  const date = offset => new Date(start + offset*day).toISOString().slice(0,10);
  const current = new Map(), previous = new Map();
  let omitted = 0;
  for (const row of data.rows) {
    check(row.first_day === data.first || (data.prior && row.first_day === date(-28)));
    if (!approvedPaths.has(row.path)) { omitted++; continue; }
    const period = row.first_day === data.first ? current : previous;
    check(!period.has(row.path));
    period.set(row.path, evidence(row));
  }
  const pages = [...current].map(([path,facts]) => ({
    path, facts, before:previous.get(path) ?? null, prompts:recommendations(facts),
  })).sort((a,b) => b.prompts.length-a.prompts.length || b.facts.paid-a.facts.paid ||
    (b.facts.search?.impressions || 0)-(a.facts.search?.impressions || 0) ||
    b.facts.visits-a.facts.visits || a.path.localeCompare(b.path));
  return { ready:true, first:data.first, last:date(27), prior:data.prior ? [date(-28),date(-1)] : null,
    pages, omitted, priorOnly:[...previous.keys()].filter(path => !current.has(path)).length };
}

export async function loadConversionReview({ db, user }) {
  if (!canSeeMarketing(user) || process.env.EDDY_MARKETING_CONVERSION_ENABLED !== "true") return null;
  try {
    const { data,error } = await db.rpc("get_eddy_conversion_review", {}, { get:true });
    check(!error);
    return readConversion(data);
  } catch {
    return { ready:false };
  }
}
