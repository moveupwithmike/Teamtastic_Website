import "server-only";

export const paths = ["holiday_party_money_page","year_end_celebration_page","large_holiday_event_page"];
const filled = v => typeof v==="string" && Boolean(v.trim());
const unique = values => values.every(filled) && new Set(values).size===values.length;

// No deposit fixture may be created for a real lead or for another run.
export function syntheticBatch(run, leads) {
  return run?.status==="running" && filled(run.id) && Array.isArray(run.lead_ids) &&
    run.lead_ids.length===3 && unique(run.lead_ids) && Array.isArray(leads) && leads.length===3 &&
    ["id","submission_id","prospect_id","lead_source"].every(k=>unique(leads.map(l=>l[k]))) &&
    leads.every(l=>run.lead_ids.includes(l.id) && paths.includes(l.lead_source) &&
      l.context?.certification_run_id===run.id && l.context.synthetic_test===true &&
      l.context.external_send===false && l.email===`cert+${run.id.slice(0,8)}-${paths.indexOf(l.lead_source)+1}@example.com` &&
      l.email_normalized===l.email);
}

export function evaluateBatch(run, leads, {notifications,tasks,deals,payments,conversions,messages}) {
  const checks=[];
  const check=(key,label,passed,detail)=>checks.push({key,label,passed:passed===true,detail});
  const match=(lead,kind,delay)=>tasks.some(t=>t.prospect_id===lead.prospect_id && t.source==="holiday_sla" &&
    t.fingerprint===`holiday:${kind}:${lead.id}` &&
    (delay===undefined || Date.parse(t.due_at)-Date.parse(lead.created_at)===delay));
  const count=prefix=>tasks.filter(t=>t.fingerprint?.startsWith("holiday:"+prefix+":")).length;
  const payment=payments.length===1 ? payments[0] : null;
  const paid=deals.find(d=>d.id && d.id===payment?.deal_id);
  const conversion=conversions.length===1 ? conversions[0] : null;
  const first=leads.find(l=>l.id===run.lead_ids[0]);
  check("three_capture_pages","All three holiday capture paths",syntheticBatch(run,leads),"Distinct run-bound fictional submissions");
  check("qualification_fields","Qualification fields",leads.every(l=>[l.preferred_event_date,l.event_timezone,
    l.preferred_time,l.budget_range,l.decision_timeline].every(filled)),"Date, time zone, time, budget and timing retained");
  check("crm_sync","CRM prospect synchronization",unique(leads.map(l=>l.prospect_id)),"One distinct prospect per submission");
  check("deal_creation","Deal creation and next actions",deals.length===3 && unique(deals.map(d=>d.id)) &&
    leads.every(l=>deals.some(d=>d.prospect_id===l.prospect_id && filled(d.next_action) &&
      Number.isFinite(Date.parse(d.next_action_due_at)))),"One deal with a dated next action per prospect");
  check("notifications","Notification workflow without external sends",notifications.length===6 &&
    leads.every(l=>["customer_confirmation","internal_email"].every(type=>notifications.some(n=>
      n.lead_id===l.id && n.notification_type===type && n.status==="test_suppressed" && n.provider_message_id===null))),
    "Two suppressed notifications for each submission");
  check("response_tasks","15-minute response tasks",count("speed-to-lead")===3 &&
    leads.every(l=>match(l,"speed-to-lead",900000)),"One correctly timed task per lead");
  check("followups","Day 1, 3 and 7 follow-ups",count("followup")===9 &&
    leads.every(l=>[1,3,7].every(day=>match(l,"followup:"+day,day*86400000))),"All three follow-ups per lead");
  check("december_risk","December capacity warnings",count("december-risk")===3 &&
    leads.every(l=>match(l,"december-risk")),"One capacity warning per lead");
  check("deposit_attribution","Deposit attribution and deal progression",paid?.prospect_id===first?.prospect_id &&
    ["deposit_paid","event_scheduled"].includes(paid?.stage) && payment?.payment_kind==="deposit" &&
    Number(payment.amount)===200 && payment.currency==="usd","One $200 deposit on the intended deal");
  check("portal_handoff","Client portal handoff",Boolean(paid && conversion && conversion.lead_id===first?.id &&
    conversion.prospect_id===paid.prospect_id && conversion.deal_id===paid.id && filled(conversion.client_id) &&
    filled(conversion.event_id) && conversion.client_id===paid.client_id && conversion.event_id===paid.event_id &&
    ["converted","needs_event_details"].includes(conversion.status)),"Matching client, event, lead and deal");
  check("duplicate_safety","Duplicate protection",unique(leads.map(l=>l.submission_id)) &&
    payments.length===1 && conversions.length===1,"Unique submissions and one payment and conversion");
  check("zero_external_messages","Zero external messages",messages.length===0,
    `${messages.length} provider messages detected`);
  return checks;
}
