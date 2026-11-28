-- One shared request clock for Website research and explicit diagnostic reads.
-- Row locks serialize reservations; no source or system switch is enabled.
create function public.reserve_website_news_request(p_diagnostic boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.signal_sources%rowtype; t timestamptz; n timestamptz:=clock_timestamp(); c public.system_config%rowtype;
begin
 select * into c from public.system_config where id=true;
 if not p_diagnostic and (not coalesce(c.master_enabled,false) or not coalesce(c.phase3_research_enabled,false)) then
  return jsonb_build_object('allowed',false,'reason','phase3_research_disabled');
 end if;
 select * into s from public.signal_sources where provider='gdelt' for update;
 if s.id is null then raise exception 'news_source_missing'; end if;
 if not p_diagnostic and not s.enabled then return jsonb_build_object('allowed',false,'reason','signal_source_disabled'); end if;
 t:=nullif(s.config->>'news_request_not_before','')::timestamptz;
 if t>n then return jsonb_build_object('allowed',false,'reason','provider_cooldown','retry_at',t); end if;
 update public.signal_sources set config=jsonb_set(coalesce(config,'{}'::jsonb),'{news_request_not_before}',to_jsonb(n+interval '6 seconds')) where id=s.id;
 return jsonb_build_object('allowed',true,'reason','reserved');
end $$;
create function public.defer_website_news_requests(p_not_before timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.signal_sources%rowtype; t timestamptz;
begin
 if p_not_before is null or p_not_before<=clock_timestamp() then raise exception 'future_cooldown_required'; end if;
 select * into s from public.signal_sources where provider='gdelt' for update;
 if s.id is null then raise exception 'news_source_missing'; end if;
 t:=greatest(p_not_before,nullif(s.config->>'news_request_not_before','')::timestamptz);
 update public.signal_sources set config=jsonb_set(coalesce(config,'{}'::jsonb),'{news_request_not_before}',to_jsonb(t)) where id=s.id;
 return jsonb_build_object('saved',true,'retry_at',t);
end $$;
revoke all on function public.reserve_website_news_request(boolean),public.defer_website_news_requests(timestamptz) from public,anon,authenticated;
grant execute on function public.reserve_website_news_request(boolean),public.defer_website_news_requests(timestamptz) to service_role;
