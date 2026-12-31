import "server-only";

// One record per Contacts row in the workbook pinned by the SQL view.
// The private projection includes the role evidence and no email addresses.
// Never infer a purchase from a booking role, a payment handoff, or a company match.
const signals = {
  booking: [1, "The other provider named this person as the booking contact."],
  repeat: [2, "Listed as a contact for two events you hosted on different dates."],
  contact: [3, "The other provider listed this person as the event contact."],
  organizer: [3, "The event correspondence identifies an organizer."],
  prizes: [3, "Coordinated event logistics and prizes."],
  link: [3, "Confirmed or shared the meeting link for the group."],
  setup: [3, "Asked the provider about event logistics."],
  invoice: [3, "Received an invoice. Approval authority is unknown."],
  payment: [3, "Coordinated payment with a colleague. Approval authority is unknown."],
  feedback: [4, "Replied with feedback. The planning role is unclear."],
  feedbackRequest: [4, "Received a feedback request. The planning role is unclear."],
  reminder: [4, "Received a reminder. Confirm who organized the event."],
  reply: [4, "Acknowledged a message. The planning role is unclear."],
  research: [4, "Check the original record for a booking or coordination role."],
};

export function hostedOwner(user, env = process.env) {
  const owner = (env.EDDY_WARM_PROSPECTS_OWNER_EMAIL || "").trim().toLowerCase();
  return Boolean(/^[^\s,@]+@[^\s,@]+$/.test(owner) && user?.email?.trim().toLowerCase() === owner);
}

export function classifyHosted(row) {
  const { role_signal: signal, activity, related_date: relatedDate } = row;
  const held = row.source_status === "On hold" || ["exclude", "hold"].includes(row.review_status);
  let [tier, reason] = signals[signal] || signals.research;
  if (held) {
    tier = 4;
    reason = "On hold. Preserve the restriction during review.";
  } else if (!row.contact_name?.trim() || !row.company_label?.trim()) {
    tier = 4;
    reason = "The contact name or company is incomplete.";
  } else if (signal === "repeat" && (!relatedDate || relatedDate === row.record_date)) {
    tier = 4;
    reason = "Confirm a second event date for this contact.";
  } else if (row.evidence_match !== "email") {
    tier = 4;
    reason = ({
      name: "Only the name matched. Verify identity and event role.",
      unmatched: "No direct match in the linked record.",
      unavailable: "The linked source was unavailable for verification.",
    })[row.evidence_match] || "Verify the contact against the source.";
  }
  return {
    id: row.source_row, company: row.company_label || "Company unknown",
    group: row.company_group, person: row.contact_name || "Name missing",
    partner: row.event_partner || "Unknown provider", date: row.record_date,
    activity: activity || "Event", tier, reason, held,
    relatedDate: tier <= 2 ? relatedDate : null,
    match: row.evidence_match,
  };
}

export async function loadHostedReview(db) {
  try {
    const { data, error } = await db.from("eddy_previously_hosted")
      .select("source_row,company_group,company_label,contact_name,event_partner,record_date,source_status,evidence_match,review_status,role_signal,activity,related_date")
      .order("source_row").limit(388);
    // Do not show a partial cohort, wrong import, or connection failure as valid counts.
    if (error || !Array.isArray(data) || data.length !== 387
      || new Set(data.map(row => row.source_row)).size !== data.length
      || data.some(row => !Number.isInteger(row.source_row) || !Object.hasOwn(signals, row.role_signal)
        || !/^\d{4}-\d\d-\d\d$/.test(row.record_date) || /^2026-0[12]-/.test(row.record_date)
        || !row.review_status || !row.source_status)) return null;
    return data.map(classifyHosted);
  } catch {
    return null;
  }
}
