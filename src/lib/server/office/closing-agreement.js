import "server-only";

// The baseline comes only from owner-controlled server configuration.
// Proposal metadata is untrusted and can only supply the candidate.
const validVersion = value => typeof value==="string" && /^[A-Za-z0-9_-]{1,32}$/.test(value);
function validClauses(clauses) {
  return Array.isArray(clauses) && clauses.length>0 && clauses.length<=60 &&
    clauses.every(text=>typeof text==="string" && text.trim() && text.length<=6000);
}
function baseline(user) {
  try {
    const raw=process.env.EDDY_AGREEMENT_TEMPLATE_JSON;
    if (!raw || raw.length>64000) return null;
    const template=JSON.parse(raw);
    if (!user?.id || template.approvedBy!==user.id || !validVersion(template.version) ||
        typeof template.approvedAt!=="string" || !Number.isFinite(Date.parse(template.approvedAt)) ||
        new Date(template.approvedAt).toISOString()!==template.approvedAt ||
        Date.parse(template.approvedAt)>Date.now() || !validClauses(template.clauses)) return null;
    return template;
  } catch { return null; }
}

function compare(template,candidate) {
  if (!candidate) return "No agreement supplied for this quote.";
  if (candidate.version!==template.version) return "Template version differs. Request a new review.";
  if (!validClauses(candidate.clauses) || Object.keys(candidate).some(k=>!["version","clauses"].includes(k))) {
    return "Agreement format needs manual review.";
  }
  const changed=[], missing=[];
  template.clauses.forEach((text,i)=>{
    if (i>=candidate.clauses.length) missing.push(i+1);
    else if (candidate.clauses[i]!==text) changed.push(i+1);
  });
  const extra=candidate.clauses.length-template.clauses.length;
  return [
    changed.length && "Changed sections · "+changed.join(", "),
    missing.length && "Missing sections · "+missing.join(", "),
    extra>0 && "Additional sections · "+extra,
  ].filter(Boolean).join(". ") || "All sections match the reviewed template. Signature and acceptance still require verification.";
}

export async function attachAgreementReview(db,user,targets) {
  const template=baseline(user);
  for (const {card} of targets) {
    card.agreement=template ? "Agreement evidence unavailable." : "No owner-approved template configured.";
  }
  if (!template || !targets.length) return;
  try {
    const {data,error}=await db.from("eddy_sales_proposals")
      .select("id,deal_id,updated_at,agreement:metadata->closing_agreement")
      .in("id",targets.map(({offer})=>offer.id));
    if (error || !Array.isArray(data)) return;
    for (const {card,offer} of targets) {
      const matches=data.filter(p=>p.id===offer.id);
      if (matches.length!==1 || matches[0].deal_id!==offer.deal ||
          matches[0].updated_at!==offer.revision) continue;
      card.agreement="Template "+template.version+" · "+compare(template,matches[0].agreement);
    }
  } catch { /* Keep agreement evidence unavailable. Do not expose transport errors. */ }
}
