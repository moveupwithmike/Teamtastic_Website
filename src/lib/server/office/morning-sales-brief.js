import "server-only";
import { dateInTimeZone } from "../booking-time";
import { canSeeRetention } from "./retention";
import { loadOpportunityCalendar } from "./opportunity-calendar";

// The caller must supply the authenticated context returned by getOfficeDb().
// An additional office admin does not automatically participate in the pilot.
export function canSeeSalesBrief(user) {
  const owner = process.env.EDDY_SALES_BRIEF_OWNER_ID;
  return process.env.EDDY_SALES_BRIEF_ENABLED === "true" &&
    Boolean(owner?.trim()) && user?.id === owner && user.is_anonymous !== true;
}

const rules = {
  customers: ["payment", "service"],
  inquiries: ["qualified", "intent"],
  followups: ["call", "response", "expired", "verify", "reply", "due", "unresolved"],
  proposals: ["decision"],
  previous: ["cooldown"],
  research: ["research"],
};
const communications = new Set(["hold", "sent", "draft", "proposal", "uncertain", "none", "stale"]);

function optionalText(value) {
  if (value == null) return null;
  if (typeof value !== "string") throw new Error("Invalid label");
  return value.trim().slice(0, 100) || null;
}

function date(value) {
  if (value == null) return null;
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error("Invalid date");
  return value;
}

// Whitelist the serialized fields. Never pass a raw RPC response or error to the browser.
function readCard(row, section) {
  if (!rules[section].includes(row.reason) || !communications.has(row.communication)) {
    throw new Error("Unknown evidence");
  }
  return {
    name: optionalText(row.name), company: optionalText(row.company),
    interest: optionalText(row.interest), eventDate: date(row.eventDate),
    reason: row.reason, communication: row.communication,
    evidenceAt: date(row.evidenceAt), dueAt: date(row.dueAt), deadline: date(row.deadline),
    score: Number.isFinite(row.score) ? row.score : null,
  };
}

// Keep only the fields used by the read-only client. Never send eligibility
// IDs, hidden rows or the full retention response across the client boundary.
function calendarCard(entry) {
  return {
    name: entry.person, company: entry.company, interest: entry.interest, kind: entry.kind,
    day: entry.day, through: entry.planning?.through, rule: entry.planning?.rule,
    expected: entry.planning?.expected, prior: entry.date, reviewAt: entry.reviewAt,
    confidence: entry.confidence, explanation: entry.explanation, waiting: entry.state === "waiting",
    upcoming: entry.band > 0,
  };
}

async function withCalendar(office, brief) {
  // A cooldown card has no safe join key. Replace this one section from
  // verified calendar records instead of joining by name or adding totals.
  const replacePrevious = (total, cards) => brief.sections.map(section =>
    section.key === "previous" ? { key: "previous", total, cards } : section);
  try {
    const source = await loadOpportunityCalendar(office, undefined, { forBrief: true });
    if (!source?.ready || source.today !== dateInTimeZone(new Date(brief.asOf), "America/New_York")) {
      throw new Error("Calendar unavailable for this business day");
    }
    const previous = source.entries.filter(entry => entry.band === 0 && entry.kind === "customer");
    const losses = source.entries.filter(entry => entry.band === 0 && entry.kind === "lost");
    const upcoming = source.entries.filter(entry => entry.band > 0);
    return {
      ...brief, sections: replacePrevious(previous.length, previous.slice(0, 12).map(calendarCard)),
      calendar: {
        ready: true, clues: source.clues, upcoming: source.counts.slice(1),
        lostTotal: losses.length, losses: losses.slice(0, 3).map(calendarCard),
        next: upcoming.slice(0, 3).map(calendarCard),
      },
    };
  } catch {
    // Keep the other five priorities available. Never fall back to weaker
    // cooldown evidence or represent an unavailable calendar as zero reviews.
    return { ...brief, sections: replacePrevious(null, []), calendar: { ready: false } };
  }
}

export async function loadSalesBrief({ db, user }) {
  if (!canSeeSalesBrief(user)) return null;
  try {
    const { data, error } = await db.rpc("get_eddy_morning_sales_brief");
    if (error || data?.version !== 1 || !date(data.asOf) || typeof data.mailboxCurrent !== "boolean" ||
        !data.sections || typeof data.sections !== "object" || Array.isArray(data.sections) ||
        Object.keys(data.sections).some(key => !Object.hasOwn(rules, key))) throw new Error("Incomplete brief");

    const sections = Object.keys(rules).map(key => {
      if (!Object.hasOwn(data.sections,key)) return { key, total: 0, cards: [] };
      const { total, cards } = data.sections[key];
      if (!Number.isSafeInteger(total) || total < 1 || !Array.isArray(cards) ||
          cards.length !== Math.min(12, total)) throw new Error("Incomplete section");
      return { key, total, cards: cards.map(row => readCard(row, key)) };
    });
    const brief = { ready: true, asOf: data.asOf, mailboxCurrent: data.mailboxCurrent, sections };
    return canSeeRetention(user) ? withCalendar({ db, user }, brief) : brief;
  } catch {
    return { ready: false };
  }
}
