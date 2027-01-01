-- Phase 3A/3B: saved research only. No jobs, writes, activation or backfill.
set local lock_timeout='3s';

-- Compare addresses inside the private boundary. Return no contact details,
-- and accept only a saved Apollo candidate key, never an arbitrary address.
create function automation.eddy_research_separate(candidate_key uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists (
    select from eddy_review.historical_contacts h
    where lower(btrim(h.work_email))=p.email_normalized
       or lower(btrim(h.company_label))=lower(btrim(a.company_name))
       or lower(btrim(h.contact_name))=lower(btrim(p.full_name))
  )
  from public.apollo_candidates a
  left join public.manual_apollo_enrichments m on m.candidate_id=a.id
  left join public.prospects p on p.id::text=m.result->>'prospect_id'
  where a.id=candidate_key and a.discovery_query->>'protected_search_id' is not null
$$;
revoke all on function automation.eddy_research_separate(uuid) from public,anon,authenticated,service_role;
grant execute on function automation.eddy_research_separate(uuid) to service_role;

create function public.get_eddy_prospect_research(search_ids uuid[]) returns jsonb
language sql stable security invoker set search_path='' set jit=off as $$
with searches as materialized (
  select s.id,s.completed_at,s.created_count,s.employee_min,s.employee_max
  from public.protected_lead_searches s
  where cardinality(search_ids) between 1 and 10 and s.id=any(search_ids)
    and s.provider='apollo' and s.status='completed' and s.completed_at<=now()
    and s.approved_at<=s.completed_at and nullif(btrim(s.approved_by),'') is not null
    and s.prepare_receipt_id is not null and s.run_receipt_id is not null
    and s.created_count between 0 and 25 and s.created_count<=s.max_contacts
    and s.result @> '{"discovery_only":true,"outreach_sent":false}'::jsonb
), candidates as materialized (
  select s.id search_id,a.id,a.apollo_person_id,a.first_name,a.company_name,a.job_title,
    c.id company_id,c.domain,c.employee_count,t.status review,
    case
      when nullif(btrim(a.company_name),'') is null or nullif(btrim(a.first_name),'') is null
        or nullif(btrim(a.apollo_person_id),'') is null
        or count(*) over(partition by lower(btrim(a.apollo_person_id)))<>1
        or automation.eddy_research_separate(a.id) is not true
        or exists(select from public.prospects x left join public.companies cx on cx.id=x.company_id
          where x.id is distinct from p.id and (x.metadata->>'apollo_person_id'=a.apollo_person_id
            or x.email_normalized=p.email_normalized
            or (x.status='previous_inquiry' and lower(btrim(cx.name))=lower(btrim(a.company_name)))))
        then 'held'
      when a.status='discovered' and m.id is null then 'discovery'
      when a.status='discovered' and m.status='no_match' and m.search_id=s.id
        and m.person_id=a.apollo_person_id and m.result->>'prospect_id' is null then 'no_match'
      when a.status='enriched' and m.status='completed' and m.search_id=s.id
        and m.person_id=a.apollo_person_id and m.result @> '{"research_only":true,"send_enabled":false,"matched":true}'::jsonb
        and m.result->>'company_id'=c.id::text and c.lifecycle_stage='prospect'
        and p.metadata->>'manual_enrichment_id'=m.id::text and p.metadata->>'apollo_person_id'=m.person_id
        and p.metadata->>'email_status'='verified' and p.source='apollo'
        and p.status in ('researching','qualified') and pc.classification='research_seed'
        and p.metadata->>'synthetic_test' is distinct from 'true'
        and lower(btrim(p.first_name))=lower(btrim(a.first_name))
        and lower(btrim(p.job_title))=lower(btrim(a.job_title))
        and lower(btrim(c.name))=lower(btrim(a.company_name))
        and c.domain=lower(btrim(a.company_domain)) and c.employee_count=a.company_employee_count
        and c.employee_count between s.employee_min and s.employee_max
        and p.email_normalized=lower(btrim(p.email)) and split_part(p.email_normalized,'@',2)=c.domain
        and t.prospect_id=p.id and t.source='manual_apollo_enrichment'
        and t.status in ('open','in_progress','completed') and tc.classification='research_seed'
        and not exists(select from public.latest_production_record_classifications x
          where ((x.record_type='task' and x.record_id=t.id) or (x.record_type='prospect' and x.record_id=p.id))
          and x.classification is distinct from 'research_seed')
        and not exists(select from public.suppression_list x where x.email_normalized=p.email_normalized)
        and not exists(select from public.deals d where d.prospect_id=p.id)
        and not exists(select from public.leads l where l.prospect_id=p.id or l.email_normalized=p.email_normalized)
        and not exists(select from public.messages x where x.prospect_id=p.id)
        then 'enriched'
      else 'held' end stage
  from searches s join public.apollo_candidates a on a.discovery_query->>'protected_search_id'=s.id::text
  left join public.manual_apollo_enrichments m on m.candidate_id=a.id
  left join public.prospects p on p.id::text=m.result->>'prospect_id'
  left join public.companies c on c.id=p.company_id
  left join public.tasks t on t.id::text=m.result->>'review_task_id'
  left join public.production_record_classification_status pc on pc.record_type='prospect' and pc.record_id=p.id
  left join public.production_record_classification_status tc on tc.record_type='task' and tc.record_id=t.id
  order by a.id limit 251
), signals as (
  select x.company_id, x.observed_at, x.expires_at, left(x.evidence,321) headline,
    left(x.source_url,501) url, left(x.raw_data->>'published_at',40) published,
    left(x.raw_data->>'event_date',20) event_date,
    x.reviewed_at, nullif(btrim(x.reviewed_by),'') is not null reviewed
  from public.signals x where x.company_id in (select company_id from candidates where stage='enriched')
  order by x.observed_at desc,x.id limit 501
)
select jsonb_build_object('version',1,'asOf',now(),
  'searches',coalesce((select jsonb_agg(jsonb_build_object('id',id,'date',completed_at,'expected',created_count)
    order by completed_at,id) from searches),'[]'),
  'people',coalesce((select jsonb_agg(jsonb_build_object('id',id,'search',search_id,'stage',stage)
    || case when stage='held' then '{}'::jsonb else jsonb_build_object('first',left(first_name,61),
      'role',left(job_title,121),'company',left(company_name,121)) end
    || case when stage='enriched' then jsonb_build_object('companyKey',company_id,'domain',domain,
      'size',employee_count,'review',review) else '{}'::jsonb end order by id) from candidates),'[]'),
  'signals',coalesce((select jsonb_agg(to_jsonb(x)) from signals x),'[]'))
$$;
revoke all on function public.get_eddy_prospect_research(uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_prospect_research(uuid[]) to service_role;
