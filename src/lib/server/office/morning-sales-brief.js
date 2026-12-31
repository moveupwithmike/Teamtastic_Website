import "server-only";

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
    return { ready: true, asOf: data.asOf, mailboxCurrent: data.mailboxCurrent, sections };
  } catch {
    return { ready: false };
  }
}
