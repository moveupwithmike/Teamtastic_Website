export type Campaign = {
  id: string;
  approved_at: string | null;
  research_status: string;
  candidate_limit: number;
  targeting: { organization_domains?: string[]; industries?: string[]; excluded_domains?: string[]; titles: string[]; seniorities: string[]; locations: string[]; employee_min: number; employee_max: number };
};

export function campaignResearchEnabled(config: Record<string, unknown>, campaign: Campaign | null) {
  return Boolean(config.master_enabled && campaign?.approved_at && campaign.research_status === "researching"
    && config.active_sales_campaign_id === campaign.id);
}

export function campaignSearchParameters(campaign: Campaign, existing: number, page: number, maximum = 10) {
  const count = Math.max(0, Math.min(10, Number.isFinite(maximum) ? Math.floor(maximum) : 0, Math.max(0, campaign.candidate_limit - existing)));
  const params = new URLSearchParams({
    include_similar_titles: "true", page: String(page), per_page: String(count),
  });
  for (const title of campaign.targeting.titles) params.append("person_titles[]", title);
  for (const seniority of campaign.targeting.seniorities) params.append("person_seniorities[]", seniority);
  for (const location of campaign.targeting.locations) params.append("organization_locations[]", location);
  params.append("organization_num_employees_ranges[]", `${campaign.targeting.employee_min},${campaign.targeting.employee_max}`);
  params.append("contact_email_status[]", "verified");
  for (const domain of campaign.targeting.organization_domains || []) params.append("q_organization_domains_list[]", domain);
  if (campaign.targeting.industries?.length) params.set("q_keywords", campaign.targeting.industries.join(" "));
  return { count, params };
}

export function campaignOutreachCopy(prospect: Record<string, unknown>, company: string, postalAddress?: string | null) {
  const first = String(prospect.first_name || prospect.full_name || "there").trim().split(/\s+/)[0];
  return {
    subject: `A hosted game-show idea for ${company}`.slice(0, 120),
    bodyText: [
      `Hi ${first},`, "",
      `I'm reaching out to people who organize team events at companies like ${company}.`, "",
      "I host Teamtastic: live corporate game shows where colleagues can play together from their browsers while I handle the hosting and pacing.", "",
      "If you're planning a team social or kickoff, would you like a short demo and a couple of format ideas for your group? We would confirm the date and scope together before booking.", "",
      "Michael", "Teamtastic", postalAddress || "", "A promotional message from Teamtastic.", "If this isn't relevant, reply no thanks and I won't follow up.",
    ].join("\n"),
  };
}

// Exclusions are enforced locally, avoiding unsupported provider filter assumptions.
export function campaignExcludesDomain(campaign: Campaign, value: string | null | undefined) {
  if (!value) return false;
  let domain: string;
  try { domain = new URL(value.includes("://") ? value : `https://${value}`).hostname.toLowerCase().replace(/^www\./, ""); } catch { return false; }
  return (campaign.targeting.excluded_domains || []).some((excluded) => domain === excluded || domain.endsWith(`.${excluded}`));
}
