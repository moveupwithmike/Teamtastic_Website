-- Isolated database only, with reporting enabled and no prior claims.
begin;
do $test$
declare
  r text;
  t text;
  topic uuid;
  second_topic uuid;
  rejected_topic uuid;
  week date := date_trunc('week', clock_timestamp() at time zone 'UTC')::date;
  d date := (clock_timestamp() at time zone 'UTC')::date;
  tries integer;
begin
  foreach t in array array['public.search_blog_drafts','public.eddy_search_write_days','public.eddy_keyword_days'] loop
    if not (select relrowsecurity from pg_class where oid=t::regclass) then raise exception 'RLS off for %',t; end if;
    foreach r in array array['anon','authenticated'] loop
      if has_table_privilege(r,t,'select,insert,update,delete,truncate,references,trigger')
        or has_function_privilege(r,'public.guard_eddy_search_write()','execute')
        or has_function_privilege(r,'public.guard_eddy_search_brief()','execute') then
        raise exception 'unexpected client grant for % on %',r,t;
      end if;
    end loop;
    if has_table_privilege('service_role',t,'delete,truncate,references,trigger') then
      raise exception 'excessive server grant on %',t;
    end if;
  end loop;
  set local role service_role;
  insert into public.search_content_suggestions(fingerprint,kind,title,target_path,query,brief,evidence)
    values ('first','article','A','/blog/a','team','brief','{}') returning id into topic;
  insert into public.search_content_suggestions(fingerprint,kind,title,target_path,query,brief,evidence,status,decided_by,decided_at)
    values ('second','article','B','/blog/b','team','brief','{}','approved','owner',now()) returning id into second_topic;
  insert into public.search_content_suggestions(fingerprint,kind,title,target_path,query,brief,evidence,status,decided_by,decided_at)
    values ('rejected','article','C','/blog/c','team','brief','{}','rejected','owner',now()) returning id into rejected_topic;
  begin
    insert into public.search_blog_drafts(suggestion_id,requested_by,status,scheduled_week)
      values(rejected_topic,'eddy-weekly','writing',week);
    raise exception 'rejected topic claimed';
  exception when sqlstate 'PSE02' then null; end;
  insert into public.search_blog_drafts(suggestion_id,requested_by,status,scheduled_week)
    values(topic,'eddy-weekly','writing',week);
  begin
    update public.search_content_suggestions set status='rejected',decided_by='owner',decided_at=now() where id=topic;
    raise exception 'stale brief decision';
  exception when sqlstate 'PSE02' then null; end;
  begin
    insert into public.search_blog_drafts(suggestion_id,requested_by,status,scheduled_week)
      values(second_topic,'eddy-weekly','writing',week);
    raise exception 'duplicate weekly draft';
  exception when unique_violation then null; end;
  for i in 2..3 loop
    update public.search_blog_drafts set status='failed' where suggestion_id=topic;
    update public.search_blog_drafts set status='writing' where suggestion_id=topic returning write_attempts into tries;
    if tries <> i then raise exception 'bad retry count'; end if;
  end loop;
  update public.search_blog_drafts set status='failed' where suggestion_id=topic;
  begin
    insert into public.search_blog_drafts(suggestion_id,requested_by,status) values(second_topic,'owner','writing');
    raise exception 'manual request bypassed cap';
  exception when sqlstate 'PSE01' then null; end;
  -- Simulate the next UTC day, without resetting the weekly slot.
  update public.eddy_search_write_days set write_day=d-1 where write_day=d;
  begin
    update public.search_blog_drafts set status='writing' where suggestion_id=topic;
    raise exception 'weekly cap bypass';
  exception when sqlstate 'PSE04' then null; end;
  insert into public.search_blog_drafts(suggestion_id,requested_by,status) values(second_topic,'owner','writing');
  begin
    update public.search_blog_drafts set title='B',description='desc',body=repeat('x',250),
      status='approved',decided_by='owner',decided_at=now() where suggestion_id=second_topic;
    raise exception 'writer skipped review';
  exception when sqlstate 'PSE02' then null; end;
  update public.search_blog_drafts set title='B',description='desc',body=repeat('x',250),status='review' where suggestion_id=second_topic;
  update public.search_blog_drafts set status='approved',decided_by='owner',decided_at=now() where suggestion_id=second_topic;
  begin
    update public.search_blog_drafts set body=repeat('y',250) where suggestion_id=second_topic;
    raise exception 'approved copy changed';
  exception when sqlstate 'PSE02' then null; end;
end;
$test$;
rollback;
