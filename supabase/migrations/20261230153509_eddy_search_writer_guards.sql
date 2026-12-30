-- The earlier migrations have shipped. Narrow inherited default grants here.
revoke all on public.search_blog_drafts from public, anon, authenticated, service_role;
grant select, insert, update on public.search_blog_drafts to service_role;

alter table public.search_blog_drafts
  add column write_attempts integer not null default 1 check (write_attempts > 0);

create table public.eddy_search_write_days (
  write_day date primary key,
  attempts smallint not null check (attempts between 1 and 3)
);
alter table public.eddy_search_write_days enable row level security;
revoke all on public.eddy_search_write_days from public, anon, authenticated, service_role;
grant select, insert, update on public.eddy_search_write_days to service_role;

-- Each worker must commit its writing claim before contacting the provider.
-- Count failed and stalled attempts too. A losing unique/revision race rolls
-- back the counter in the same transaction. The database supplies the date.
create function public.guard_eddy_search_write() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  d constant date := (clock_timestamp() at time zone 'UTC')::date;
  brief_status text;
begin
  if tg_op = 'UPDATE' then
    if old.status in ('approved','rejected')
       or old.scheduled_week is distinct from new.scheduled_week
       or old.suggestion_id <> new.suggestion_id then
      raise exception 'locked draft' using errcode = 'PSE02';
    end if;
    new.write_attempts := old.write_attempts;
    if new.status <> 'writing' then
      if (old.status = 'writing' and new.status in ('failed','review'))
         or (old.status = 'review' and new.status in ('review','approved','rejected')) then
        return new;
      end if;
      raise exception 'invalid draft transition' using errcode = 'PSE02';
    end if;
    if old.status <> 'failed' and not
      (old.status = 'writing' and old.updated_at <= clock_timestamp() - interval '5 minutes') then
      raise exception 'draft already reserved' using errcode = 'PSE02';
    end if;
    new.write_attempts := old.write_attempts + 1;
  else
    if new.status <> 'writing' then
      raise exception 'draft must start with a claim' using errcode = 'PSE02';
    end if;
    new.write_attempts := 1;
  end if;

  if not exists (select from public.system_config where id is true and master_enabled and marketing_reporting_sync_enabled) then
    raise exception 'writer paused' using errcode = 'PSE03';
  end if;
  -- Serialize a scheduled claim with an owner acting on an older brief form.
  select status into brief_status from public.search_content_suggestions
    where id = new.suggestion_id for update;
  if not found or brief_status = 'rejected'
     or (new.scheduled_week is null and brief_status <> 'approved') then
    raise exception 'ineligible brief' using errcode = 'PSE02';
  end if;
  if new.scheduled_week is not null and new.write_attempts > 3 then
    raise exception 'weekly attempt limit' using errcode = 'PSE04';
  end if;
  insert into public.eddy_search_write_days as daily (write_day, attempts) values (d, 1)
    on conflict (write_day) do update set attempts = daily.attempts + 1
    where daily.attempts < 3;
  if not found then
    raise exception 'daily attempt limit' using errcode = 'PSE01';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_eddy_search_write() from public, anon, authenticated, service_role;
create trigger guard_eddy_search_write before insert or update on public.search_blog_drafts
  for each row execute function public.guard_eddy_search_write();

-- Once drafting starts, decisions concern the versioned copy, not its source.
create function public.guard_eddy_search_brief() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select from public.search_blog_drafts where suggestion_id = old.id) then
    raise exception 'draft already reserved' using errcode = 'PSE02';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_eddy_search_brief() from public, anon, authenticated, service_role;
create trigger guard_eddy_search_brief before update of status, title, brief on public.search_content_suggestions
  for each row execute function public.guard_eddy_search_brief();
