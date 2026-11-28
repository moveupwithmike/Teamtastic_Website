import { authorizeWebhook, errorText, functionError, serviceClient } from "../_shared/runtime.ts";
import { campaignSearchParameters, campaignExcludesDomain, type Campaign } from "../_shared/campaign.ts";

import { completeApolloFollowons, failApolloAttempt, recoverApolloResults, saveApolloResult } from "../_shared/apollo-recovery.ts";

const TITLES = [
  "people operations", "human resources", "employee experience", "workplace experience",
  "culture", "chief people officer", "head of people", "office manager", "chief of staff",
];
const SENIORITIES = ["manager", "director", "head", "vp", "c_suite"];

function clean(value: unknown, limit = 300) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, limit) || null;
}

export async function handleApolloDiscovery(request: Request, dependencies={authorize:authorizeWebhook,createClient:serviceClient,fetcher:fetch}) {
  const unauthorized = await dependencies.authorize(request, "APOLLO_DISCOVERY_WEBHOOK_SECRET");
  if (unauthorized) return unauthorized;
  const requestBody = await request.json().catch(() => ({}));
  const approvedSearchId = clean(requestBody?.search_request_id, 60);
  const receiptId = clean(requestBody?.receipt_id, 60);

  const supabase = dependencies.createClient();
  let recovered=0;
  if(!approvedSearchId) { try { recovered=await recoverApolloResults(supabase,"discovery"); } catch { return functionError("apollo_result_recovery_failed"); } }
  const { data: config, error: configError } = await supabase.from("system_config")
    .select("master_enabled,active_sales_campaign_id,phase3_apollo_discovery_enabled,phase3_apollo_results_per_run,prospecting_enabled,eddie_apollo_search_enabled,eddie_apollo_search_max_contacts")
    .eq("id", true).single();
  if (configError || !config) return functionError("config_query_failed");
  if (!approvedSearchId && (!config.master_enabled || !config.phase3_apollo_discovery_enabled)) return Response.json({discovered:0,recovered,skipped:true,reason:"apollo_discovery_disabled",credits_consumed:0,send_enabled:false});
  const apiKey = Deno.env.get("APOLLO_API_KEY");
  if (!apiKey) return Response.json({ discovered: 0, reason: "apollo_key_missing", credits_consumed: 0 }, { status: 500 });


  if(!approvedSearchId) { try { await completeApolloFollowons(supabase,"discovery",config.active_sales_campaign_id); } catch { return functionError("apollo_followon_failed"); } }
  let approvedSearch = null;
  if (approvedSearchId) {
    const { data, error } = await supabase.from("protected_lead_searches").select("*")
      .eq("id", approvedSearchId).eq("provider", "apollo").maybeSingle();
    if (error || !data || data.status !== "queued" || data.run_receipt_id !== receiptId) {
      return Response.json({ discovered: 0, reason: "approved_search_not_found", credits_consumed: 0 }, { status: 409 });
    }
    if (!config.master_enabled || !config.eddie_apollo_search_enabled
      || data.max_contacts > config.eddie_apollo_search_max_contacts
      || data.estimated_credits !== 0 || data.hard_credit_cap !== 0) {
      await supabase.from("protected_lead_searches").update({
        status: "failed", error: "approved_search_disabled_or_over_limit", completed_at: new Date().toISOString(),
      }).eq("id", data.id).eq("status", "queued");
      return Response.json({ discovered: 0, reason: "approved_search_disabled_or_over_limit", credits_consumed: 0 }, { status: 409 });
    }
    const { data: claimed, error: claimError } = await supabase.from("protected_lead_searches").update({
      status: "running", started_at: new Date().toISOString(), error: null,
    }).eq("id", data.id).eq("status", "queued").select("*").maybeSingle();
    if (claimError || !claimed) return Response.json({ discovered: 0, reason: "approved_search_already_claimed", credits_consumed: 0 }, { status: 409 });
    approvedSearch = claimed;
  }

  const { data: run, error: runError } = await supabase.from("source_runs").insert({
    run_type: "apollo_enrichment",
    provider: "apollo",
    status: "started",
    decision: { discovery_only: true, protected_search_id: approvedSearch?.id || null, enrichment_performed: false, credits_consumed: 0, send_enabled: false },
  }).select("id").single();
  if (runError || !run) {
    if (approvedSearch) {
      await supabase.from("protected_lead_searches").update({
        status: "failed", error: "source_run_creation_failed", actual_credits: 0,
        completed_at: new Date().toISOString(),
      }).eq("id", approvedSearch.id).eq("status", "running");
    }
    return functionError("source_run_creation_failed");
  }

  if (!approvedSearch && (!config.master_enabled || !config.phase3_apollo_discovery_enabled)) {
    await supabase.from("source_runs").update({
      status: "skipped", completed_at: new Date().toISOString(),
      decision: { reason: "apollo_discovery_disabled", credits_consumed: 0, send_enabled: false },
    }).eq("id", run.id);
    return Response.json({ discovered: 0, skipped: true, credits_consumed: 0, send_enabled: false });
  }

  try {
    let campaign: Campaign | null = null;
    let automaticLimit=0;
    let campaignQuery: URLSearchParams | null = null;
    if (!approvedSearch) {
      const { data: claim, error } = await supabase.rpc("begin_apollo_provider_attempt", {p_run_id:run.id,p_kind:"discovery"});
      if(error) throw error;
      if(!claim?.allowed) {
        const saved=await supabase.from("source_runs").update({status:"skipped",completed_at:new Date().toISOString(),decision:{reason:claim?.reason,send_enabled:false}}).eq("id",run.id).select("id").single();
        if(saved.error||!saved.data)throw Error("Skip receipt save failed");
        return Response.json({discovered:0,recovered,reason:claim?.reason,send_enabled:false});
      }
      campaign=claim.campaign;
      const search=campaignSearchParameters(campaign!,0,claim.page,claim.limit);
      automaticLimit=claim.limit;
      campaignQuery = search.params;
    }
    const titles = approvedSearch?.titles || campaign?.targeting.titles || TITLES;
    const seniorities = approvedSearch?.seniorities || campaign?.targeting.seniorities || SENIORITIES;
    const locations = approvedSearch?.locations || campaign?.targeting.locations || ["United States"];
    const employeeRange = approvedSearch
      ? `${approvedSearch.employee_min},${approvedSearch.employee_max}`
      : campaign ? `${campaign.targeting.employee_min},${campaign.targeting.employee_max}` : "25,2000";
    const industryKeywords = approvedSearch?.industry_keywords || [];
    const limit = approvedSearch
      ? Math.min(Number(approvedSearch.max_contacts), Number(config.eddie_apollo_search_max_contacts), 25)
      : automaticLimit;
    const url = new URL("https://api.apollo.io/api/v1/mixed_people/api_search");
    for (const title of titles) url.searchParams.append("person_titles[]", title);
    for (const seniority of seniorities) url.searchParams.append("person_seniorities[]", seniority);
    for (const location of locations) url.searchParams.append("organization_locations[]", location);
    url.searchParams.append("organization_num_employees_ranges[]", employeeRange);
    if (industryKeywords.length) url.searchParams.set("q_keywords", industryKeywords.join(" "));
    url.searchParams.set("contact_email_status[]", "verified");
    url.searchParams.set("include_similar_titles", "true");
    url.searchParams.set("page", "1");
    url.searchParams.set("per_page", String(limit));
    if (campaignQuery) url.search = campaignQuery.toString();

    const response = await dependencies.fetcher(url, {
      method: "POST",
      headers: { "Accept": "application/json", "Content-Type": "application/json", "Cache-Control": "no-cache", "x-api-key": apiKey },
      body: "{}",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`Apollo search ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const payload = await response.json();
    if(!Array.isArray(payload?.people))throw Error("Invalid Apollo search response");
    const people = payload.people.slice(0,limit);
    const snapshots: Record<string,unknown>[] = [];
    let created = 0;
    let duplicates = 0;
    for (const person of people) {
      if (!person?.id) continue;
      const organization = person.organization || {};
      if (campaign && campaignExcludesDomain(campaign, organization.primary_domain || organization.website_url)) continue;
      const snapshot = {
        apollo_person_id: String(person.id),
        apollo_organization_id: clean(person.organization_id || organization.id, 100),
        first_name: clean(person.first_name, 100),
        last_name: clean(person.last_name, 100),
        full_name: clean(person.name || `${person.first_name || ""} ${person.last_name || ""}`, 200),
        job_title: clean(person.title, 200),
        linkedin_url: clean(person.linkedin_url, 500),
        location: clean([person.city, person.state, person.country].filter(Boolean).join(", "), 300),
        company_name: clean(organization.name || person.organization_name, 200),
        company_domain: clean(organization.primary_domain || organization.website_url, 300),
        company_employee_count: Number(organization.estimated_num_employees || 0) || null,
        discovery_query: {
          campaign_id: campaign?.id || null,
          protected_search_id: approvedSearch?.id || null,
          audience_name: approvedSearch?.audience_name || "Default People and workplace leaders",
          business_purpose: approvedSearch?.business_purpose || "Existing scheduled B2B discovery configuration",
          titles, industry_keywords: industryKeywords, seniorities,
          organization_locations: locations, employee_range: employeeRange,
        },
        provider_summary: { has_email: Boolean(person.has_email), email_status: person.email_status || null, photo_url_present: Boolean(person.photo_url) },
      };
      if(campaign) { snapshots.push(snapshot); continue; }
      const {data:inserted,error}=await supabase.from("apollo_candidates").upsert(snapshot,{onConflict:"apollo_person_id",ignoreDuplicates:true}).select("id").maybeSingle();
      if (error) throw error;
      if (inserted) created++; else duplicates++;
    }

    if(campaign) {
      const result=await saveApolloResult(supabase,run.id,snapshots);
      await completeApolloFollowons(supabase,"discovery",config.active_sales_campaign_id);
      return Response.json({...result,recovered,enrichment_performed:false,credits_consumed:0,send_enabled:false});
    }

    const completedRun = await supabase.from("source_runs").update({
      status: "completed", records_scanned: people.length, records_created: created, completed_at: new Date().toISOString(),
      decision: { discovery_only: true, protected_search_id: approvedSearch?.id || null, returned: people.length, created, duplicates, enrichment_performed: false, credits_consumed: 0, prospecting_enabled: config.prospecting_enabled, send_enabled: false },
    }).eq("id", run.id).select("id").single();
    if(completedRun.error || !completedRun.data)throw Error("Search completion receipt save failed");
    if (approvedSearch) { const finishedSearch=await supabase.from("protected_lead_searches").update({
      status: "completed", returned_count: people.length, created_count: created,
      duplicate_count: duplicates, actual_credits: 0, completed_at: new Date().toISOString(),
      result: { discovery_only: true, enrichment_performed: false, contact_details_returned: false, outreach_sent: false },
    }).eq("id", approvedSearch.id).eq("status", "running").select("id").maybeSingle();
      if(finishedSearch.error || !finishedSearch.data)throw Error("Approved search completion save failed");
    }
    await supabase.from("agent_log").insert({
      agent_name: "phase3-apollo-discovery", action: "discover_candidates", outcome: "completed",
      decision: { protected_search_id: approvedSearch?.id || null, returned: people.length, created, duplicates, enrichment_performed: false, credits_consumed: 0, send_enabled: false },
    });
    if (campaign) {
      const advanced = await supabase.rpc("advance_campaign_research", { p_stage: "enrich" });
      if (advanced.error) throw advanced.error;
    }
    return Response.json({ returned: people.length, created, duplicates, enrichment_performed: false, credits_consumed: 0, send_enabled: false });
  } catch (error) {
    const failure = errorText(error).slice(0, 1000);
    if(!approvedSearch)await failApolloAttempt(supabase,run.id,error,false);
    if(approvedSearch) await supabase.from("source_runs").update({ status: "failed", error: failure, completed_at: new Date().toISOString() }).eq("id", run.id);
    if (approvedSearch) await supabase.from("protected_lead_searches").update({
      status: "failed", error: failure, actual_credits: 0, completed_at: new Date().toISOString(),
    }).eq("id", approvedSearch.id).eq("status", "running");
    return new Response("Apollo discovery failed", { status: 500 });
  }
}
