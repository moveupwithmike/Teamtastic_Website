-- Website Office only. Server authorization supplies the verified actor.
-- No SECURITY DEFINER, client grants, production promotion or outbound work.
create or replace function public.complete_website_research_review(
  p_task_id uuid, p_expected_updated_at timestamptz, p_actor text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  initial_prospect uuid;
  person public.prospects%rowtype;
  review public.tasks%rowtype;
begin
  if p_task_id is null or p_expected_updated_at is null or p_actor is null
    or length(btrim(p_actor)) not between 3 and 254 or position('@' in p_actor) < 2 then
    raise exception using errcode='P0001',message='research_review_invalid';
  end if;
  select prospect_id into initial_prospect from public.tasks where id=p_task_id;
  if initial_prospect is null then
    raise exception using errcode='P0001',message='research_review_unavailable';
  end if;
  -- Keep a consistent contact-before-task lock order. No external calls.
  select * into person from public.prospects where id=initial_prospect for update;
  if not found then
    raise exception using errcode='P0001',message='research_review_unavailable';
  end if;
  select * into review from public.tasks where id=p_task_id for update;
  if not found or review.prospect_id is distinct from initial_prospect
    or review.source is distinct from 'manual_apollo_enrichment'
    or person.status in ('suppressed','not_interested','disqualified')
    or not exists(select 1 from public.production_record_classification_status
      where record_type='task' and record_id=review.id and classification='research_seed')
    or not exists(select 1 from public.production_record_classification_status
      where record_type='prospect' and record_id=person.id and classification='research_seed') then
    raise exception using errcode='P0001',message='research_review_unavailable';
  end if;
  -- Parent research classification can mask an explicit task QA/production
  -- label in the rollup view. A conflicting explicit label must still block.
  if exists(select 1 from public.latest_production_record_classifications
    where record_type='task' and record_id=review.id and classification<>'research_seed') then
    raise exception using errcode='P0001',message='research_review_unavailable';
  end if;
  if review.status='completed' then
    return jsonb_build_object('task_id',review.id,'prospect_id',person.id,'completed',false,'already_completed',true);
  end if;
  if review.status not in ('open','in_progress') or review.updated_at is distinct from p_expected_updated_at then
    raise exception using errcode='P0001',message='research_review_changed';
  end if;
  update public.tasks set status='completed',updated_at=clock_timestamp() where id=review.id;
  -- Any audit failure rolls back completion; retries never add a second log.
  insert into public.agent_log(agent_name,action,outcome,prospect_id,decision)
  values('office','complete_website_research_review','completed',person.id,
    jsonb_build_object('task_id',review.id,'actor',lower(btrim(p_actor)),
      'previous_status',review.status,'status','completed','outreach_approved',false));
  return jsonb_build_object('task_id',review.id,'prospect_id',person.id,'completed',true,'already_completed',false);
end;
$$;
revoke all on function public.complete_website_research_review(uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.complete_website_research_review(uuid,timestamptz,text) to service_role;
