-- Website growth review records only; all fixtures and queued work roll back.
-- No emails, advertising, public page changes or Stripe calls occur.
begin;
set local role service_role;
do $$
declare
  token text:=gen_random_uuid()::text;
  brief uuid:=gen_random_uuid();
  experiment uuid;
  inquiry uuid;
  person uuid;
  result jsonb;
  decision_blocked boolean:=false;
  i integer;
  arm text;
  visitor_experiment uuid:=gen_random_uuid();
  control_session uuid:=gen_random_uuid();
  variant_session uuid:=gen_random_uuid();
  qa_session uuid:=gen_random_uuid();
begin
  if exists(select 1 from public.system_config where id=true and (outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled)) then raise exception 'Outbound must remain off'; end if;
  insert into public.growth_briefs(id,brief_date,period_start,period_end,summary,segments,recommendations)
  values(brief,date '2099-04-01',date '2099-03-03',date '2099-04-01','{}',
    jsonb_build_array(jsonb_build_object('landing_page','/virtual-team-building','utm_source','qa-'||token,'utm_campaign',token,'leads',3,'qualified_leads',0,'conversions',0,'qualification_rate',0,'conversion_rate',0)),'[]');
  result:=public.prepare_growth_experiment_queue();
  select id into experiment from public.growth_experiments where source_brief_id=brief and primary_metric='qualified_lead_rate';
  if experiment is null or result->>'automatic_changes' is distinct from 'false' then raise exception 'Review proposal not created safely'; end if;
  perform public.record_growth_experiment_transition(experiment,'approve','qa-owner','Rollback-only evaluation; no public page change',null);
  perform public.record_growth_experiment_transition(experiment,'start','qa-owner',null,null);
  update public.growth_experiments set started_at=now()-interval '1 hour',review_due_at=now()-interval '1 second',minimum_sample_per_variant=20 where id=experiment;

  -- A minimum sample is required even if the first observed variant succeeds.
  for i in 1..2 loop
    inquiry:=gen_random_uuid();arm:=case when i=1 then 'control' else 'variant' end;
    insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,landing_page,utm_source,utm_campaign,lead_score,context)
    values(inquiry,gen_random_uuid(),'Experiment rollback QA',inquiry||'@example.invalid',inquiry||'@example.invalid','event_quiz','/virtual-team-building','qa-'||token,token,case when arm='variant' then 70 else 0 end,
      jsonb_build_object('experiment_id',experiment,'experiment_variant',arm,'synthetic_test',false));
    insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence)
    values('lead',inquiry,'production','Rollback-only experiment regression','qa-owner','{}');
    if arm='variant' then
      person:=public.sync_inbound_lead(inquiry);
      insert into public.deals(prospect_id,title,stage) select person,'Rollback experiment qualification','qualified' where not exists(select 1 from public.deals where prospect_id=person);
      update public.deals set stage='qualified' where prospect_id=person;
    end if;
  end loop;
  result:=public.evaluate_growth_experiment(experiment);
  if result->>'recommendation'<>'collect_data' then raise exception 'Insufficient sample produced a winner'; end if;
  begin perform public.complete_growth_experiment(experiment,'adopt','Too early','qa-owner');
  exception when others then
    if SQLERRM not like 'Premature winner blocked:%' then raise; end if;
    decision_blocked:=true;
  end;
  if not decision_blocked then raise exception 'Premature adoption was accepted'; end if;

  for i in 1..58 loop
    inquiry:=gen_random_uuid();arm:=case when i<=19 then 'control' when i<=38 then 'variant' else 'control' end;
    insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,landing_page,utm_source,utm_campaign,lead_score,context)
    values(inquiry,gen_random_uuid(),'Experiment rollback QA',inquiry||'@example.invalid',inquiry||'@example.invalid','event_quiz','/virtual-team-building','qa-'||token,token,case when arm='variant' or i>38 then 70 else 0 end,
      jsonb_build_object('experiment_id',experiment,'experiment_variant',arm,'synthetic_test',i>38));
    insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence)
    values('lead',inquiry,case when i>38 then 'test_qa' else 'production' end,'Rollback-only experiment regression','qa-owner','{}');
    if arm='variant' or i>38 then
      person:=public.sync_inbound_lead(inquiry);
      insert into public.deals(prospect_id,title,stage) select person,'Rollback experiment qualification','qualified' where not exists(select 1 from public.deals where prospect_id=person);
      update public.deals set stage='qualified' where prospect_id=person;
    end if;
  end loop;
  result:=public.evaluate_growth_experiment(experiment);
  if (result->'control'->>'sample')::int<>20 or (result->'variant'->>'sample')::int<>20 or (result->'control'->>'successes')::int<>0 or (result->'variant'->>'successes')::int<>20 then raise exception 'Test records contaminated the experiment: %',result; end if;
  if result->>'status'<>'ready_review' or result->>'recommendation'<>'adopt' then raise exception 'Sufficient clear evidence not ready for owner review: %',result; end if;
  result:=public.complete_growth_experiment(experiment,'adopt','Controlled fixture evidence verified','qa-owner');
  if result->>'status'<>'completed' or result->>'next_experiment_id' is null then raise exception 'Owner decision did not record a next proposal'; end if;
  if not exists(select 1 from public.growth_experiments where id=(result->>'next_experiment_id')::uuid and status='proposed') then raise exception 'Follow-up was launched instead of proposed'; end if;
  insert into public.growth_experiments(id,title,hypothesis,target_page,utm_source,utm_campaign,primary_metric,baseline_value,baseline_sample_size,minimum_sample_size,fingerprint,proposed_action)
  values(visitor_experiment,'Rollback visitor experiment','Verify consented traffic measurement','/virtual-team-building','qa-'||token,token,'visitor_to_lead_rate',0,0,20,'visitor-qa:'||token,'Rollback only');
  perform public.record_growth_experiment_transition(visitor_experiment,'approve','qa-owner','Rollback-only traffic evaluation',null);
  perform public.record_growth_experiment_transition(visitor_experiment,'start','qa-owner',null,null);
  update public.growth_experiments set started_at=now()-interval '1 hour' where id=visitor_experiment;
  insert into public.funnel_events(session_id,event_name,landing_page,utm_source,utm_campaign,properties)
  values(control_session,'landing_page_viewed','/virtual-team-building','qa-'||token,token,jsonb_build_object('experiment_id',visitor_experiment,'experiment_variant','control')),
    (variant_session,'landing_page_viewed','/virtual-team-building','qa-'||token,token,jsonb_build_object('experiment_id',visitor_experiment,'experiment_variant','variant')),
    (qa_session,'landing_page_viewed','/virtual-team-building','qa-'||token,token,jsonb_build_object('experiment_id',visitor_experiment,'experiment_variant','control','synthetic_test',true));
  insert into public.funnel_events(session_id,submission_id,event_name,landing_page,utm_source,utm_campaign,properties)
  values(variant_session,gen_random_uuid(),'lead_captured','/virtual-team-building','qa-'||token,token,jsonb_build_object('experiment_id',visitor_experiment,'experiment_variant','variant')),
    (qa_session,gen_random_uuid(),'lead_captured','/virtual-team-building','qa-'||token,token,jsonb_build_object('experiment_id',visitor_experiment,'experiment_variant','control','synthetic_test',true));
  result:=public.evaluate_growth_experiment(visitor_experiment);
  if (result->'control'->>'sample')::int<>1 or (result->'variant'->>'sample')::int<>1 or (result->'control'->>'successes')::int<>0 or (result->'variant'->>'successes')::int<>1 then raise exception 'Synthetic traffic contaminated visitor experiment: %',result; end if;
  if has_function_privilege('anon','automation.experiment_arm(jsonb,text,uuid)','execute') or has_function_privilege('authenticated','public.evaluate_growth_experiment(uuid)','execute') then raise exception 'Browser role can evaluate private experiments'; end if;
  if exists(select 1 from public.system_config where id=true and (outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled)) then raise exception 'Experiment review enabled outbound'; end if;
end $$;
rollback;
