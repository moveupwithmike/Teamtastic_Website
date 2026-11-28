begin;
set local role service_role;
do $$
declare h text; a jsonb; b jsonb; enabled_before boolean; cfg_before jsonb;
begin
 select md5(to_jsonb(s)::text) into h from public.system_config s where id=true;
 select enabled,config into enabled_before,cfg_before from public.signal_sources where provider='gdelt';
 -- Positive diagnostic permission is separate from activation; only pacing metadata changes.
 update public.signal_sources set config=config-'news_request_not_before' where provider='gdelt';
 a:=public.reserve_website_news_request(true);b:=public.reserve_website_news_request(true);
 if not (a->>'allowed')::boolean or (b->>'allowed')::boolean then raise exception 'reservation did not serialize';end if;
 if (b->>'retry_at')::timestamptz<clock_timestamp()+interval '5 seconds' then raise exception 'spacing too short';end if;
 a:=public.defer_website_news_requests(clock_timestamp()+interval '1 hour');
 b:=public.defer_website_news_requests(clock_timestamp()+interval '15 minutes');
 if a->>'retry_at'<>b->>'retry_at' then raise exception 'cooldown shortened';end if;
 b:=public.reserve_website_news_request(true);
 if (b->>'allowed')::boolean or b->>'reason'<>'provider_cooldown' then raise exception 'cooldown ignored';end if;
 if h<>(select md5(to_jsonb(s)::text) from public.system_config s where id=true) then raise exception 'controls changed';end if;
 if enabled_before is distinct from (select enabled from public.signal_sources where provider='gdelt') then raise exception 'source enabled changed';end if;
 if cfg_before-'news_request_not_before' is distinct from (select config-'news_request_not_before' from public.signal_sources where provider='gdelt') then raise exception 'source config changed';end if;
 if has_function_privilege('anon','public.reserve_website_news_request(boolean)','execute') or has_function_privilege('authenticated','public.defer_website_news_requests(timestamptz)','execute') then raise exception 'public access';end if;
end $$;
select 'PASS: spacing, persistent/nonshortening cooldown, controls and private permissions' as result;
rollback;
