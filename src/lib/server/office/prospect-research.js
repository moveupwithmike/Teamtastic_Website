import "server-only";
import { researchPriorities } from "./prospect-priorities";
import { eventSignal } from "../../../../supabase/functions/_shared/event-signals";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const day = 86400000;
const negative = /\b(layoffs?|laid off|job cuts?|cutting jobs|workforce reductions?|reduces?|reducing|downsizi\w*|terminat\w*|closures?|shut(?:ting)? down|bankrupt\w*|freeze|freezes|cuts?|slashing|cancell?\w*|postpon\w*|delay\w*|suspend\w*|no longer|will not|not planning)\b/i;

function selectedSearches() {
  const ids = (process.env.EDDY_PROSPECT_RESEARCH_SEARCH_IDS || "").toLowerCase().split(",").map(x => x.trim());
  return ids.length <= 10 && ids.every(x => uuid.test(x)) && new Set(ids).size === ids.length ? ids : [];
}

// Called only after Office authentication. No existing feature flag grants access.
export function canSeeProspectResearch(user) {
  const owner = process.env.EDDY_PROSPECT_RESEARCH_OWNER_ID;
  return process.env.EDDY_PROSPECT_RESEARCH_ENABLED === "true" && Boolean(owner?.trim()) &&
    user?.id === owner && user.is_anonymous !== true && selectedSearches().length > 0;
}

function check(ok) {
  if (!ok) throw Error("Incomplete research snapshot");
}

function label(value, limit = 120) {
  if (typeof value !== "string" || value.length > limit || /[@<>]|https?:\/\//i.test(value)) return null;
  return value.trim().replace(/\s+/g, " ") || null;
}

function instant(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return NaN;
  const date = value.slice(0, 10);
  return civil(date) ? Date.parse(value) : NaN;
}

function civil(date) {
  return typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date))
    && new Date(date).toISOString().slice(0, 10) === date;
}

function domain(value) {
  return typeof value === "string" && value.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)
    && !/(?:^|\.)(?:local|internal|localhost|invalid|test|example)$/.test(value);
}

function sourceUrl(value, host) {
  if (!domain(host) || typeof value !== "string" || value.length > 500 ||
      !/^https:\/\/[a-z\d.-]+\/[a-z\d/_~.-]+$/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.pathname === "/" || !(url.hostname === host || url.hostname === "www." + host)) return null;
    return url.href;
  } catch {
    return null;
  }
}

function roleFit(title) {
  if (!title || /\b(former|retired|past|ex-)\b/i.test(title)) return "unknown";
  if (/\b(employee experience|employee engagement|internal events?|workplace experience|event[s]? (manager|planner|coordinator))\b/i.test(title)) return "events";
  return /\b(people|human resources|hr|workplace|office manager|chief of staff|culture)\b/i.test(title) ? "people" : "unknown";
}

// Only reviewed, dated first-party announcements can support a timing clue.
// Collection time, article_seen_at, legacy strength and CRM score are not proof.
export function assessResearchSignals(rows, company, host, now, forPriorities = false, stamp = now) {
  if (!rows.length) return { state: "none" };
  const matches = [];
  const reasons = new Set();
  for (const row of rows) {
    const published = instant(row.published);
    const observed = instant(row.observed_at);
    const reviewed = instant(row.reviewed_at);
    const expires = instant(row.expires_at);
    const title = label(row.headline, 320);
    const url = sourceUrl(row.url, host);
    if (expires <= now || published + 30 * day <= now) { reasons.add("stale"); continue; }
    if (title && negative.test(title.replace(/[-–—]/g, " "))) return { state: "negative" };
    if (!title || !url || row.reviewed !== true || !(published <= observed && observed <= reviewed &&
        reviewed <= stamp && now < expires) || !civil(row.event_date)) {
      reasons.add("unverified");
      continue;
    }
    if (row.event_date < new Date(now).toISOString().slice(0, 10)) { reasons.add("stale"); continue; }
    const event = eventSignal(title, company);
    if (!event) { reasons.add("ambiguous"); continue; }
    matches.push({ title, url, published: row.published, event: row.event_date,
      expires: new Date(Math.min(expires, published + 30 * day)).toISOString(), topic: event.event_type });
  }
  if (!matches.length || (forPriorities && (reasons.has("unverified") || reasons.has("ambiguous")))) {
    return { state: ["unverified","ambiguous","stale"].find(x => reasons.has(x)) };
  }
  matches.sort((a,b) => Date.parse(b.published) - Date.parse(a.published) || a.url.localeCompare(b.url));
  const seen = new Map();
  const sources = new Map();
  const unique = [];
  for (const item of matches) {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if ([seen.get(key), sources.get(item.url)].some(other => other && (other.event !== item.event || other.topic !== item.topic))) {
      return { state: "ambiguous" };
    }
    if (!seen.has(key) && !sources.has(item.url)) unique.push(item);
    seen.set(key, item);
    sources.set(item.url, item);
  }
  return { state: "current", items: unique };
}

function readResearch(data, ids) {
  const prioritize = process.env.EDDY_PROSPECT_PRIORITIES_ENABLED === "true";
  const stamp = instant(data?.asOf), now = Date.now();
  check(data?.version === 1 && stamp <= now && now - stamp < 60000);
  check(Array.isArray(data.searches) && data.searches.length === ids.length &&
    Array.isArray(data.people) && data.people.length <= 250 &&
    Array.isArray(data.signals) && data.signals.length <= 500);
  const searches = new Map();
  for (const item of data.searches) {
    check(ids.includes(item.id) && !searches.has(item.id) && instant(item.date) <= stamp &&
      Number.isInteger(item.expected) && item.expected >= 0 && item.expected <= 25);
    searches.set(item.id, { date: item.date, count: item.expected, remaining: item.expected });
  }
  const seen = new Set();
  const groups = new Map();
  const totals = { discovery: 0, enriched: 0, no_match: 0, held: 0 };
  const companyKeys = new Set();
  const identities = new Map();
  const domains = new Map();
  for (const row of data.people) {
    const search = searches.get(row.search);
    check(search && --search.remaining >= 0 && typeof row.id === "string" && uuid.test(row.id) && !seen.has(row.id.toLowerCase()));
    seen.add(row.id.toLowerCase());
    check(typeof row.stage === "string" && Object.hasOwn(totals, row.stage));
    const company = label(row.company);
    const first = label(row.first, 60);
    if (row.stage === "held" || !company || !first) { totals.held++; continue; }
    const key = company.toLowerCase();
    if (!groups.has(key)) groups.set(key, { company, people: [], verified: new Map() });
    const group = groups.get(key);
    if (row.stage === "enriched") {
      check(uuid.test(row.companyKey) && domain(row.domain) && Number.isSafeInteger(row.size) && row.size > 0 &&
        ["open","in_progress","completed"].includes(row.review));
      companyKeys.add(row.companyKey);
      if (prioritize) {
        const identity = identities.get(row.companyKey);
        check(!identity || (identity.key === key && identity.domain === row.domain));
        identities.set(row.companyKey, { key, domain: row.domain });
        const host = row.domain.replace(/^www\./, "");
        if (!domains.has(host)) domains.set(host, new Set());
        domains.get(host).add(row.companyKey);
      }
      const previous = group.verified.get(row.companyKey);
      check(!previous || (previous.domain === row.domain && previous.size === row.size));
      group.verified.set(row.companyKey, { domain: row.domain, size: row.size });
    }
    totals[row.stage]++;
    const role = label(row.role);
    group.people.push({ first, role, fit: roleFit(role), stage: row.stage, searchDate: search.date,
      review: row.stage === "enriched" ? row.review : null });
  }
  check([...searches.values()].every(s => s.remaining === 0));
  check(data.signals.every(signal => companyKeys.has(signal.company_id)));
  const companies = Array.from(groups.values(), ({ company, people, verified }) => {
    const [key] = verified.keys();
    const single = verified.size === 1 ? verified.get(key) : null;
    const conflict = prioritize && single && domains.get(single.domain.replace(/^www\./, "")).size > 1;
    const match = conflict ? null : single;
    const evidence = match ? assessResearchSignals(data.signals.filter(s => s.company_id === key), company, match.domain, now, prioritize, stamp)
      : { state: verified.size ? "ambiguous" : "identity" };
    return { company, people, match, evidence };
  }).sort((a,b) => a.company.localeCompare(b.company));
  return { ready: true, asOf: data.asOf, totals, count: seen.size, companies,
    priorities: prioritize ? researchPriorities(companies) : undefined,
    searches: Array.from(searches.values(), ({ date, count }) => ({ date, count })) };
}

export async function loadProspectResearch({ db, user }) {
  if (!canSeeProspectResearch(user)) return null;
  try {
    const ids = selectedSearches();
    const { data, error } = await db.rpc("get_eddy_prospect_research", { search_ids: ids }, { get: true });
    check(!error);
    return readResearch(data, ids);
  } catch {
    return { ready: false };
  }
}
