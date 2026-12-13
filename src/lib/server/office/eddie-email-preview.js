import "server-only";
import { buildVoiceContext } from "./social-voice";
import { hasVoiceTag } from "./social-brand-drafts";
import { buildFirstContactPreview } from "./first-contact-preview";

const UUIDS = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const blocked = new Set(["suppressed", "disqualified", "not_interested"]);
const hold = message => ({ message, pendingAction: null });
const targetHelp = "Name one saved contact or paste its exact prospect ID for a review-only introduction. No draft was saved or sent.";
const normalize = value => String(value || "").normalize("NFKC").toLowerCase();

export function isStoredMessageRequest(text) {
  return /\b(?:show|read|quote|preview)\b.{0,30}\b(?:existing|saved|received|inbound)\b.{0,30}\b(?:email|reply|message|draft)\b/i.test(text);
}

function draftRequest(text) {
  if (isStoredMessageRequest(text) || /^\s*(?:please\s+)?(?:do not|don't|never)\s+(?:draft|write|compose|generate|preview)/i.test(text)) return false;
  if (/^\s*(?:how|why|what does)\b/i.test(text)) return false;
  if (/\bcampaign\b/i.test(text) && !/\b(?:chat|preview|here only)\b/i.test(text)) return false;
  return /\b(?:draft|write|compose|rewrite|revise|reword|generate|prepare|show|preview)\b[\s\S]{0,160}\b(?:email|e-mail|introduction|intro|outreach)\b/i.test(text);
}

export function looksLikeEmailDraft(text) {
  return /(?:^|\n)\s*(?:\*\*)?subject\s*:/i.test(text)
    || /(?:^|\n)\s*(?:hi|hello|dear)\s+[^\n]{1,100}[,:]/i.test(text);
}

function safeLabel(value) {
  const text = String(value || "").trim();
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,&'’()/\-]{0,159}$/u.test(text) ? text : null;
}

function namedIn(text, name) {
  const escaped = normalize(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b(?:for|to|about)\\s+${escaped}(?=$|[.,;(]|\\s+(?:at|from|with|using|based|only|please|in|and|do)\\b)`, "u").test(normalize(text));
}

async function targetId(db, text) {
  const ids = [...new Set((text.match(UUIDS) || []).map(id => id.toLowerCase()))];
  if (ids.length) return ids.length === 1 ? ids[0] : null;
  // No external search or enrichment. Beyond this bounded directory, require ID.
  const people = await db.from("prospects").select("id,full_name").order("updated_at", { ascending: false }).limit(201);
  if (people.error || !Array.isArray(people.data) || people.data.length > 200) return null;
  const matches = people.data.filter(person => safeLabel(person.full_name)
    && (namedIn(text, person.full_name) || namedIn(text, person.full_name.split(/\s+/)[0])));
  return matches.length === 1 ? matches[0].id : null;
}

export async function maybeContactEmailPreview(db, conversation) {
  const userTurns = conversation.filter(turn => turn.role === "user").map(turn => turn.content);
  const latest = userTurns.at(-1) || "";
  const subjectFrom = text => text.match(/(?:^|\n)\s*(?:use\s+)?subject(?:\s+line)?\s*:\s*([^\n]+)\s*$/im)?.[1]?.trim() || null;
  const withoutSubject = text => text.replace(/(?:^|\n)\s*(?:use\s+)?subject(?:\s+line)?\s*:[^\n]*$/gim, "");
  const refinement = text => /\b(?:shorter|longer|rewrite|revise|reword|another|alternative|change (?:it|that))\b|\bsubject(?:\s+line)?\s*:/i.test(text);
  if (isStoredMessageRequest(latest) || /^\s*(?:please\s+)?(?:do not|don't|never)\s+(?:draft|write|compose|generate|preview)/i.test(latest)) return null;
  let activeRequest = "";
  let activeSubject = null;
  let variation = 0;
  for (const text of userTurns.slice(0, -1)) {
    if (draftRequest(text)) { activeRequest = text; activeSubject = subjectFrom(text); variation++; }
    else if (activeRequest && refinement(text) && !isStoredMessageRequest(text)) {
      if (/\b(?:for|to|about)\s+/i.test(withoutSubject(text)) || (withoutSubject(text).match(UUIDS) || []).length) { activeRequest = text; activeSubject = subjectFrom(text); }
      else if (subjectFrom(text)) activeSubject = subjectFrom(text);
      variation++;
    } else { activeRequest = ""; activeSubject = null; variation = 0; }
  }
  const previousAssistant = conversation.slice(0, -1).at(-1);
  const emailHistory = Boolean(activeRequest) || (previousAssistant?.role === "assistant" && looksLikeEmailDraft(previousAssistant.content));
  const continuation = emailHistory && refinement(latest);
  if (!draftRequest(latest) && !continuation) return null;
  // Resolve a new target from the latest request; inherit only for revisions
  // that do not name a replacement. Ignore all assistant-supplied identities.
  const inheritsTarget = continuation && !/\b(?:for|to|about)\s+/i.test(withoutSubject(latest)) && !(withoutSubject(latest).match(UUIDS) || []).length;
  const request = inheritsTarget ? activeRequest : latest;
  if (!request) return hold(targetHelp);
  if (/\b(?:draft|write|prepare|compose|show|preview)\b.{0,35}\b(?:reply|response|follow[- ]?up)\b/i.test(request) && !/\b(?:intro|introduction|introductory)\b/i.test(request)) {
    return hold("A response or follow-up needs verified conversation context. Use the saved inquiry in Respond, or ask for a review-only introduction. I will not invent a prior conversation or interest.");
  }
  try {
    const id = await targetId(db, request);
    if (!id) return hold(targetHelp);
    const [personResult, classification] = await Promise.all([
      db.from("prospects").select("id,full_name,job_title,company_id,status,audience_type").eq("id", id).maybeSingle(),
      db.from("production_record_classification_status").select("classification").eq("record_type", "prospect").eq("record_id", id).maybeSingle(),
    ]);
    const person = personResult.data;
    if (personResult.error || classification.error || !person || person.id !== id || person.audience_type !== "corporate" || blocked.has(person.status)
      || !["research_seed", "production"].includes(classification.data?.classification) || !safeLabel(person.full_name)) {
      return hold("This contact is unavailable or cannot be verified for a draft preview. No draft was saved or sent.");
    }
    const companyResult = person.company_id ? await db.from("companies").select("id,name").eq("id", person.company_id).maybeSingle() : { data: null, error: null };
    if (companyResult.error || (person.company_id && (!companyResult.data || companyResult.data.id !== person.company_id || !safeLabel(companyResult.data.name)))) {
      return hold("The saved company could not be verified. Reload the contact before previewing an introduction.");
    }
    const company = companyResult.data;
    const voice = await buildVoiceContext(db, { strict: true });
    // Only owner-approved Teamtastic entries; no examples, notes, model text,
    // arbitrary company descriptions or user-supplied claims enter the copy.
    for (const key of Object.keys(voice)) voice[key] = voice[key].filter(entry => hasVoiceTag(entry, "brand:teamtastic"));
    if (!voice.avoid.length || !voice.needs_evidence.length || !voice.signatures.length || !voice.phrases.some(entry => hasVoiceTag(entry, "role:positioning"))) {
      return hold("Approved email-preview brand settings are incomplete. Review the voice library before drafting.");
    }
    const draft = buildFirstContactPreview({ voice, companyName: company?.name || null,
      jobTitle: safeLabel(person.job_title), prospectId: id, variation, identityVariant: Number.parseInt(id.slice(-8), 16),
      requestedSubject: subjectFrom(latest) || (inheritsTarget ? activeSubject : null) });
    if (!draft.ok) return hold("Approved first-contact V2 email-preview wording or subject is unavailable or failed its brand checks. Review the approved subjects, templates, signature and email guidance in the voice library. No draft was saved or sent.");
    const subject = draft.subject;
    const body = `Hi ${person.full_name.split(/\s+/)[0]},\n\n${draft.caption}`;
    // Apply avoid/length rules to the entire assembled email, including names.
    const normalized = ` ${normalize(`${subject} ${body}`).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
    const guideline = voice.rules.find(entry => hasVoiceTag(entry, "role:channel-guideline") && hasVoiceTag(entry, "channel:email"));
    const limit = Number(guideline.tags.find(tag => tag.startsWith("max-length:"))?.split(":")[1]);
    if (voice.avoid.some(entry => normalized.includes(` ${normalize(entry.body).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `)) || body.length + subject.length > Math.min(3000, limit)) {
      return hold("This preview failed its brand checks. Review the saved identity and approved wording before drafting.");
    }
    return {
      message: `Human review only. Not saved, sent or scheduled; no outreach is approved.\n\n---\nSubject: ${subject}\n\n${body}\n---\n\nSaved personalization: ${person.full_name}${company ? `; ${company.name}` : "; no company recorded"}. No company culture, workforce, needs or buying interest has been inferred.`,
      pendingAction: null,
      draftPreview: { subject, body, subject_assignment: draft.subject_assignment, prospect_id: id, company_id: person.company_id || null, voice_sources: draft.voice_sources, facts: { full_name: person.full_name, company_name: company?.name || null, job_title: safeLabel(person.job_title) }, source: "Saved identity fields; no independent company research", human_review_required: true },
    };
  } catch {
    return hold("The saved facts or approved voice library could not be loaded. Try again after checking the contact and brand settings. No draft was saved or sent.");
  }
}
