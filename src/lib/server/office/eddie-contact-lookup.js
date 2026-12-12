import "server-only";

const UUID = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi;
const label = value => {
  const text = String(value || "").trim();
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,&'’()/\-]{0,159}$/u.test(text) ? text : null;
};
const answer = message => ({message, pendingAction:null});
const help = "Name one saved contact or give its exact prospect ID. This is a read-only saved-record lookup; it does not search providers, change records or approve outreach.";

function lookupTarget(text) {
  // Leave provider discovery and action requests on their existing guarded paths.
  if (/\b(?:apollo|enrich\w*|discover\w*|new leads?|new contacts?|search audience|campaign)\b/i.test(text)) return null;
  const match = text.match(/\b(?:find|look up|locate|show(?: me)?|open|tell me about|what do you know about|what about|where is|who is|do (?:we|you) have|is there|is)\s+(.+)/i);
  if (!match) return null;
  const ids = [...new Set((text.match(UUID) || []).map(id=>id.toLowerCase()))];
  if (ids.length) return ids.length === 1 ? {id:ids[0]} : {ambiguous:true};
  const raw = match[1].replace(/^(?:the\s+)?(?:saved\s+|research\s+)?(?:contact|prospect)\s+(?:(?:called|named|for)\s+)?/i, "");
  const name = raw.split(/\s+(?:at|in|from|on|with|for|to|and|please)\b|[?.,;\n]|['’]s\b/i)[0].trim();
  if (!/^[\p{L}][\p{L}\p{M}'’ -]{1,79}$/u.test(name) || name.split(/\s+/).length>4
    || /\b(?:contact|prospect|customer|lead|task|email|draft|reply|response|report|attention|sales|system|next|my|our|the|me|all|saved|research|new|best|there|what|how|hottest|hot|highest|top|next|anything|something|it)\b/i.test(name)) return null;
  return {name};
}

export async function maybeSavedContactLookup(db, conversation) {
  const latest = conversation.at(-1);
  if (latest?.role !== "user") return null;
  const target = lookupTarget(latest.content);
  if (!target) return null;
  if (target.ambiguous) return answer(help);
  try {
    let query = db.from("prospects").select("id,full_name,job_title,company_id,status,score");
    // Names are limited to literal letters/spacing/punctuation, never PostgREST
    // filter syntax or wildcards. Look beyond the top-25 customer snapshot.
    query = target.id ? query.eq("id",target.id) : query.ilike("full_name",`%${target.name}%`);
    const people = await query.order("full_name").limit(21);
    if (people.error || !Array.isArray(people.data)) return answer("Saved contacts could not be checked. This does not mean the contact is missing. Try the Office record directly; nothing was changed.");
    if (people.data.length>20) return answer(help);
    const normalize = value => String(value).normalize("NFKC").toLowerCase();
    const matches = people.data.filter(p=>/^[0-9a-f-]{36}$/i.test(p.id) && label(p.full_name)
      && (target.id ? p.id===target.id : normalize(p.full_name)===normalize(target.name) || normalize(p.full_name).startsWith(normalize(target.name)+" ")));
    if (!matches.length) return answer("No matching saved contact was found in this lookup. Check the spelling or use its exact prospect ID; this is not a provider search. Nothing was changed.");
    if (matches.length!==1) return answer("More than one saved contact matches. Use the exact prospect ID from Office so I do not choose the wrong person. Nothing was changed.");
    const classifications = await db.from("production_record_classification_status").select("record_id,classification").eq("record_type","prospect").in("record_id",matches.map(p=>p.id));
    if (classifications.error || !Array.isArray(classifications.data)) return answer("A saved match exists, but its review classification could not be verified. Open it through Office; nothing was changed or approved.");
    const allowed = matches.filter(p=>classifications.data.some(c=>c.record_id===p.id && ["research_seed","production"].includes(c.classification)));
    if (!allowed.length) return answer("No reviewable saved contact could be verified for this lookup. QA and unclassified records are not exposed here. Nothing was changed.");
    if (allowed.length!==1) return answer("More than one saved contact matches. Use the exact prospect ID from Office so I do not choose the wrong person. Nothing was changed.");
    const p=allowed[0];
    if (["suppressed","disqualified","not_interested"].includes(p.status)) return answer("A saved contact matches, but its status restricts outreach. Review the record in Office; this lookup does not change that restriction.");
    const classification=classifications.data.find(c=>c.record_id===p.id)?.classification;
    const research=classification==="research_seed";
    const company=p.company_id ? await db.from("companies").select("id,name,employee_count").eq("id",p.company_id).maybeSingle() : {data:null,error:null};
    const co=!company.error && company.data?.id===p.company_id ? company.data : null;
    const size=Number(co?.employee_count);
    const score=p.score===null || p.score===undefined ? NaN : Number(p.score);
    const details=[`Found saved contact: ${p.full_name}.`,research ? "Research contact — kept separate from customers and sales totals. This lookup does not promote it." : "Saved production contact — this lookup does not change its status.",`Saved role: ${label(p.job_title)||"not recorded"}.`,
      p.company_id ? co && label(co.name) ? `Saved company: ${co.name}${Number.isInteger(size)&&size>0 ? `; ${size} employees recorded company-wide` : ""}.` : "Saved company details could not be verified in this lookup." : "Saved company: not recorded.",
      Number.isFinite(score)&&score>=0&&score<=100 ? `Recorded fit score: ${score}. A fit score does not establish buying interest, event need or purchasing authority.` : "Recorded fit score: unavailable.",
      `Open saved record: /office/prospects/${p.id}`,
      "Read-only lookup. No enrichment, record/task change, draft, sending, scheduling or outreach approval. Saved facts have not been independently refreshed."];
    return {...answer(details.join("\n\n")),contactLookup:{prospect_id:p.id,classification,record_url:`/office/prospects/${p.id}`,read_only:true}};
  } catch {
    return answer("Saved contacts could not be checked. This does not mean the contact is missing. Try Office directly; nothing was changed.");
  }
}
