-- Execute after the proposed migration inside BEGIN / ROLLBACK only.
-- Fixtures have no provider request, booking, payment or production classification.
create function pg_temp.reject_research_review_qa_audit() returns trigger
language plpgsql as $$ begin
  if new.action='complete_website_research_review' and new.prospect_id='ab111111-1111-4111-8111-111111111111' then
    raise exception 'qa_audit_failure';
  end if;
  return new;
end $$;

do $$
declare
  p uuid := 'ab111111-1111-4111-8111-111111111111';
  t uuid := 'ab222222-2222-4222-8222-222222222222';
  v timestamptz;
  result jsonb;
  state text;
  kind text;
  access_role text;
  checks integer := 0;
  original_contact text;
  original_task text;
  qa_contact text;
  config_hash text;
begin
  if exists(select 1 from public.prospects where id=p) or exists(select 1 from public.tasks where id=t) then raise exception 'QA fixture collision'; end if;
  select md5(to_jsonb(r)::text) into original_contact from public.prospects r where id='6ce9661d-db77-4b4a-992e-7fe2af8d6a9f';
  select md5(to_jsonb(r)::text) into original_task from public.tasks r where id='4f18b9a4-81c1-4d72-9e21-40f6cc51d493';
  select md5(to_jsonb(r)::text) into config_hash from public.system_config r where id=true;
  insert into public.prospects(id,email,full_name,status,source,score)
    values(p,'eddy-owner-completion-qa@example.invalid','[EDDY QA] Owner completion rollback','qualified','apollo',60);
  insert into public.tasks(id,prospect_id,title,status,source,fingerprint,updated_at)
    values(t,p,'[EDDY QA] Complete research review','open','manual_apollo_enrichment','eddy-qa-owner-completion-20261211','2026-12-11T00:00:00.123456Z');
  insert into public.production_record_classifications(record_type,record_id,classification,reason,actor)
    values('prospect',p,'research_seed','Transaction-only QA; never contact','codex:qa'),('task',t,'research_seed','Transaction-only QA','codex:qa');
  select updated_at into v from public.tasks where id=t;
  select md5(to_jsonb(r)::text) into qa_contact from public.prospects r where id=p;

  if (select prosecdef from pg_proc where oid='public.complete_website_research_review(uuid,timestamptz,text)'::regprocedure) then raise exception 'Must remain security invoker'; end if;
  checks:=checks+1;
  foreach access_role in array array['anon','authenticated'] loop
    if has_function_privilege(access_role,'public.complete_website_research_review(uuid,timestamptz,text)','execute') then raise exception 'Unexpected client privilege'; end if;
    execute format('set local role %I',access_role);
    begin
      perform public.complete_website_research_review(t,v,'owner@example.invalid');
      raise exception 'Client execution unexpectedly allowed';
    exception when insufficient_privilege then null; end;
    execute 'set local role none';
    checks:=checks+1;
  end loop;
  execute 'set local role service_role';
  result:=public.complete_website_research_review(t,v,'owner@example.invalid');
  execute 'set local role none';
  if result->>'completed' is distinct from 'true' or not exists(select 1 from public.tasks where id=t and status='completed') then raise exception 'Service completion failed'; end if;
  checks:=checks+1;
  if (select count(*) from public.agent_log where action='complete_website_research_review' and prospect_id=p and decision->>'actor'='owner@example.invalid' and decision->>'outreach_approved'='false')<>1 then raise exception 'Missing audit'; end if;
  checks:=checks+1;
  result:=public.complete_website_research_review(t,v,'owner@example.invalid');
  if result->>'already_completed' is distinct from 'true' or (select count(*) from public.agent_log where action='complete_website_research_review' and prospect_id=p)<>1 then raise exception 'Replay duplicated audit'; end if;
  checks:=checks+1;
  if exists(select 1 from jsonb_array_elements(public.get_daily_action_queue()) q where q->>'id'=t::text) then raise exception 'Research entered customer queue'; end if;
  checks:=checks+1;
  if (select md5(to_jsonb(r)::text) from public.prospects r where id=p) is distinct from qa_contact then raise exception 'Completion changed contact'; end if;
  checks:=checks+1;

  update public.tasks set status='open',updated_at=clock_timestamp() where id=t;
  select updated_at into v from public.tasks where id=t;
  begin
    perform public.complete_website_research_review(t,v-interval '1 second','owner@example.invalid');
    raise exception 'Expected stale rejection';
  exception when raise_exception then if sqlerrm<>'research_review_changed' then raise; end if; end;
  checks:=checks+1;
  foreach state in array array['suppressed','not_interested','disqualified'] loop
    update public.prospects set status=state where id=p;
    begin
      perform public.complete_website_research_review(t,v,'owner@example.invalid');
      raise exception 'Expected suppression rejection';
    exception when raise_exception then if sqlerrm<>'research_review_unavailable' then raise; end if; end;
    checks:=checks+1;
  end loop;
  update public.prospects set status='qualified' where id=p;
  foreach kind in array array['task','prospect'] loop
    foreach state in array array['test_qa','production','unresolved'] loop
      insert into public.production_record_classifications(record_type,record_id,classification,reason,actor)
        values(kind,case when kind='task' then t else p end,state,'Transaction-only negative test','codex:qa');
      begin
        perform public.complete_website_research_review(t,v,'owner@example.invalid');
        raise exception 'Expected classification rejection';
      exception when raise_exception then if sqlerrm<>'research_review_unavailable' then raise; end if; end;
      checks:=checks+1;
    end loop;
    insert into public.production_record_classifications(record_type,record_id,classification,reason,actor)
      values(kind,case when kind='task' then t else p end,'research_seed','Restore transaction-only QA research state','codex:qa');
  end loop;
  update public.tasks set source='holiday_sla_escalation' where id=t;
  select updated_at into v from public.tasks where id=t;
  begin
    perform public.complete_website_research_review(t,v,'owner@example.invalid');
    raise exception 'Expected wrong-source rejection';
  exception when raise_exception then if sqlerrm<>'research_review_unavailable' then raise; end if; end;
  checks:=checks+1;
  update public.tasks set source='manual_apollo_enrichment',status='cancelled' where id=t;
  select updated_at into v from public.tasks where id=t;
  begin
    perform public.complete_website_research_review(t,v,'owner@example.invalid');
    raise exception 'Expected cancelled rejection';
  exception when raise_exception then if sqlerrm<>'research_review_changed' then raise; end if; end;
  checks:=checks+1;
  update public.tasks set status='open',prospect_id=null where id=t;
  select updated_at into v from public.tasks where id=t;
  begin
    perform public.complete_website_research_review(t,v,'owner@example.invalid');
    raise exception 'Expected missing-link rejection';
  exception when raise_exception then if sqlerrm<>'research_review_unavailable' then raise; end if; end;
  checks:=checks+1;
  update public.tasks set prospect_id=p where id=t;
  select updated_at into v from public.tasks where id=t;
  begin
    perform public.complete_website_research_review(gen_random_uuid(),v,'owner@example.invalid');
    raise exception 'Expected missing-task rejection';
  exception when raise_exception then if sqlerrm<>'research_review_unavailable' then raise; end if; end;
  checks:=checks+1;
  begin
    perform public.complete_website_research_review(t,null,'owner@example.invalid');
    raise exception 'Expected missing-version rejection';
  exception when raise_exception then if sqlerrm<>'research_review_invalid' then raise; end if; end;
  checks:=checks+1;
  begin
    perform public.complete_website_research_review(t,v,'');
    raise exception 'Expected missing-actor rejection';
  exception when raise_exception then if sqlerrm<>'research_review_invalid' then raise; end if; end;
  checks:=checks+1;

  create trigger eddy_qa_research_audit_failure before insert on public.agent_log
    for each row execute function pg_temp.reject_research_review_qa_audit();
  begin
    perform public.complete_website_research_review(t,v,'owner@example.invalid');
    raise exception 'Expected audit failure';
  exception when raise_exception then if sqlerrm<>'qa_audit_failure' then raise; end if; end;
  drop trigger eddy_qa_research_audit_failure on public.agent_log;
  if not exists(select 1 from public.tasks where id=t and status='open') or (select count(*) from public.agent_log where action='complete_website_research_review' and prospect_id=p)<>1 then raise exception 'Audit failure did not roll back task'; end if;
  checks:=checks+1;
  update public.tasks set status='in_progress' where id=t;
  select updated_at into v from public.tasks where id=t;
  result:=public.complete_website_research_review(t,v,'owner@example.invalid');
  if result->>'completed' is distinct from 'true' then raise exception 'In-progress completion failed'; end if;
  checks:=checks+1;

  if (select md5(to_jsonb(r)::text) from public.prospects r where id='6ce9661d-db77-4b4a-992e-7fe2af8d6a9f') is distinct from original_contact then raise exception 'Ashley changed'; end if;
  checks:=checks+1;
  if (select md5(to_jsonb(r)::text) from public.tasks r where id='4f18b9a4-81c1-4d72-9e21-40f6cc51d493') is distinct from original_task then raise exception 'Original review changed'; end if;
  checks:=checks+1;
  if (select md5(to_jsonb(r)::text) from public.system_config r where id=true) is distinct from config_hash then raise exception 'Configuration changed'; end if;
  checks:=checks+1;
  perform set_config('eddy.qa_completion_checks',checks::text,true);
end $$;
select current_setting('eddy.qa_completion_checks')::integer as passed_assertions;
