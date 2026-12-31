import "server-only";

const archived = "previous_inquiry";
export const levels = { high: "High", probable: "Probable", unverified: "Unverified" };
const sources = {
  holiday_party_money_page: "Holiday event request",
  virtual_team_building_money_page: "Virtual team building request",
  event_quiz: "Event quiz",
  holiday_planning_checklist: "Holiday planning checklist",
};

// A truncated result must never look like a complete archive.
async function rows(query) {
  const { data, count, error } = await query;
  if (error || !Array.isArray(data) || data.length !== count) throw Error("Incomplete inquiry review");
  return data;
}

function verifyRecords(index, type, records) {
  const expected = new Set(index.filter(row => row.record_type === type).map(row => row.record_id));
  if (records.length !== expected.size || records.some(row => !expected.delete(row.id))) {
    throw Error("Inquiry classification mismatch");
  }
}

function timeline({ forms, calls, mail, stages, review }) {
  const events = [];
  for (const form of forms) {
    const details = [
      form.team_size && form.team_size.replace("under-", "Under ") + " people",
      form.preferred_event_date && "Requested date " + form.preferred_event_date,
    ].filter(Boolean);
    events.push({ at: form.created_at, label: sources[form.lead_source] || "Website inquiry", detail: details.join(" · ") });
  }
  for (const call of calls) {
    const label = call.status === "cancelled" ? "Planning call cancelled"
      : review.appointment_declined && calls.length === 1 ? "Planning invitation declined" : "Planning call scheduled";
    events.push({ at: call.starts_at, label, detail: "Scheduled time only. Attendance unverified." });
  }
  for (const message of mail) {
    const at = message.received_at || message.sent_at || message.created_at;
    if (Date.parse(at) > Date.parse(review.reviewed_at)) continue;
    const internal = message.message_type === "internal_notification";
    const label = internal ? "Internal notification" : message.direction === "inbound" ? "Incoming message"
      : message.message_type === "booking" ? "Booking email" : "Outgoing email";
    events.push({ at, label, detail: internal ? "" : message.subject, status: message.status });
  }
  for (const stage of stages) {
    const label = stage.to_stage === archived ? "Archived as a previous inquiry"
      : "Stage recorded · " + stage.to_stage.replaceAll("_", " ");
    events.push({ at: stage.entered_at, label });
  }
  if (events.some(event => !Number.isFinite(Date.parse(event.at)))) throw Error("Invalid history date");
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export async function loadPreviousInquiries(db, { history = false } = {}) {
  try {
    const select = (table, fields) => db.from(table).select(fields, { count: "exact" });
    const [index, prospects, deals] = await Promise.all([
      rows(select("production_record_classification_status", "record_type,record_id")
        .eq("classification", archived).in("record_type", history ? ["prospect", "deal", "lead", "booking"] : ["prospect", "deal"])),
      rows(select("prospects", history ? "id,full_name" : "id").eq("status", archived)),
      rows(select("deals", "id,prospect_id,review:metadata->inquiry_review")
        .eq("stage", archived).eq("outcome", archived)),
    ]);
    verifyRecords(index, "prospect", prospects);
    verifyRecords(index, "deal", deals);
    const people = prospects.map(person => person.id);
    const byPerson = new Map(deals.map(deal => [deal.prospect_id, deal]));
    if (byPerson.size !== people.length || byPerson.size !== deals.length) return null;
    for (const id of people) {
      const review = byPerson.get(id)?.review;
      if (review?.category !== archived || !Object.hasOwn(levels, review.confidence)
        || review.outreach_approved !== false || !review.basis?.trim()
        || !Number.isFinite(Date.parse(review.reviewed_at))) return null;
    }
    if (!history || !people.length) return deals.map(deal => ({ id: deal.prospect_id, confidence: deal.review.confidence }));

    const [forms, calls, mail, stages] = await Promise.all([
      rows(select("leads", "id,prospect_id,company,lead_source,team_size,preferred_event_date,created_at")
        .eq("status", archived).in("prospect_id", people).order("created_at")),
      rows(select("bookings", "id,prospect_id,starts_at,status").in("prospect_id", people)),
      rows(select("messages", "prospect_id,message_type,direction,subject,status,received_at,sent_at,created_at")
        .in("prospect_id", people)),
      rows(select("deal_stage_history", "deal_id,to_stage,entered_at").in("deal_id", deals.map(deal => deal.id))),
    ]);
    verifyRecords(index, "lead", forms);
    verifyRecords(index, "booking", calls);
    const order = Object.keys(levels);
    return prospects.map(person => {
      const deal = byPerson.get(person.id);
      const { review } = deal;
      const linked = row => row.prospect_id === person.id;
      const submissions = forms.filter(linked);
      const historyRows = stages.filter(stage => stage.deal_id === deal.id);
      if (!submissions.length || !historyRows.some(stage => stage.to_stage === archived)) {
        throw Error("Missing inquiry history");
      }
      return {
        id: person.id, name: person.full_name || "Unknown contact",
        company: [...submissions].reverse().find(form => form.company)?.company || "Company unknown",
        first: submissions[0].created_at, confidence: review.confidence, basis: review.basis,
        events: timeline({ forms: submissions, calls: calls.filter(linked), mail: mail.filter(linked), stages: historyRows, review }),
      };
    }).sort((a, b) => order.indexOf(a.confidence) - order.indexOf(b.confidence) || Date.parse(b.first) - Date.parse(a.first));
  } catch {
    return null;
  }
}
