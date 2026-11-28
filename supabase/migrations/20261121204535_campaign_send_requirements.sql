alter table public.system_config add column prospecting_postal_address text check(length(prospecting_postal_address)<=500);

create function public.get_campaign_launch_checks(p_campaign_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  with c as(select * from public.eddie_campaigns where id=p_campaign_id),
  f as(select * from public.final_production_certifications order by started_at desc limit 1),
  s as(select * from public.system_config where id=true),
  h as(select public.sales_provider_readiness() data)
  select jsonb_build_array(
    jsonb_build_object('key','campaign_review','label','Campaign assets reviewed','passed',coalesce((select approved_at is not null from c),false)),
    jsonb_build_object('key','apollo','label','Apollo connection','passed',coalesce((select (data->>'fresh')::boolean and (data->>'apollo')::boolean from h),false)),
    jsonb_build_object('key','sender','label','Verified sending domain','passed',coalesce((select (data->>'fresh')::boolean and (data->>'resend')::boolean from h),false)),
    jsonb_build_object('key','postal','label','Business mailing address','passed',coalesce((select length(trim(prospecting_postal_address))>10 from s),false)),
    jsonb_build_object('key','technical','label','Technical customer-journey rehearsal','passed',exists(select 1 from public.b2b_certification_runs where status='passed')),
    jsonb_build_object('key','stripe','label','Stripe provider sandbox check','passed',coalesce((select (preflight_evidence->>'stripe_verified')::boolean from f),false)),
    jsonb_build_object('key','browsers','label','Cross-browser inquiry check','passed',coalesce((select (preflight_evidence->>'cross_browser_forms_verified')::boolean from f),false)),
    jsonb_build_object('key','inbox','label','Inbox placement reviewed','passed',coalesce((select (preflight_evidence->>'email_auth_inbox_verified')::boolean from f),false)),
    jsonb_build_object('key','delivery','label','Host and delivery review','passed',coalesce((select (preflight_evidence->>'hosted_delivery_reviewed')::boolean from f),false)),
    jsonb_build_object('key','observation','label','24-hour observation','passed',coalesce((select observation_ends_at<=now() from f),false),'ends_at',(select observation_ends_at from f)),
    jsonb_build_object('key','signoff','label','Owner launch sign-off','passed',exists(select 1 from public.final_production_certifications where status='passed'))
  )
$$;
revoke all on function public.get_campaign_launch_checks(uuid) from public,anon,authenticated;
grant execute on function public.get_campaign_launch_checks(uuid) to service_role;

do $$
declare def text;
begin
  select pg_get_functiondef('public.review_campaign_outreach(uuid,text,text,text,text,text)'::regprocedure) into def;
  def:=replace(def,'  select * into p from public.prospects', $guard$
  if not exists(select 1 from public.system_config where id=true and length(trim(prospecting_postal_address))>10
    and position(prospecting_postal_address in p_body)>0)
    or position('reply no thanks' in lower(p_body))=0 or position('Teamtastic' in p_body)=0 then
    raise exception 'Include the configured business address, Teamtastic identity, and reply no thanks in the reviewed body';
  end if;
  select * into p from public.prospects
$guard$);
  execute def;
  select pg_get_functiondef('public.reserve_email_send(text,text)'::regprocedure) into def;
  def:=replace(def,'    daily_cap:=least(5,daily_cap);', $guard$
    daily_cap:=least(5,daily_cap);
    if length(trim(coalesce(config.prospecting_postal_address,'')))<11 then
      return jsonb_build_object('allowed',false,'reason','postal_address_required');
    end if;
$guard$);
  execute def;
  select pg_get_functiondef('public.sign_off_final_production_certification(uuid,text)'::regprocedure) into def;
  def:=replace(def,'  update public.final_production_certifications set status=''passed''',
    '  if not coalesce((r.preflight_evidence->>''hosted_delivery_reviewed'')::boolean,false) then raise exception ''Host and delivery review required''; end if; update public.final_production_certifications set status=''passed''');
  execute def;
  select pg_get_functiondef('public.record_final_certification_attestation(uuid,text,boolean,text,text)'::regprocedure) into def;
  def:=replace(def,'''cross_browser_forms_verified'',''email_auth_inbox_verified''', '''cross_browser_forms_verified'',''email_auth_inbox_verified'',''hosted_delivery_reviewed''');
  execute def;
  select pg_get_functiondef('public.set_campaign_research(uuid,boolean,text)'::regprocedure) into def;
  def:=replace(def,'  if p_enabled then','  if p_enabled and c.research_status=''researching'' then return jsonb_build_object(''changed'',false,''research_enabled'',true); end if; if p_enabled then');
  execute def;
end
$$;

create function automation.enforce_campaign_candidate_limit()
returns trigger language plpgsql security invoker set search_path='' as $$
declare c public.eddie_campaigns%rowtype;
begin
  if new.discovery_query->>'campaign_id' is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('candidate-limit:'||(new.discovery_query->>'campaign_id'),0));
  select * into c from public.eddie_campaigns where id=(new.discovery_query->>'campaign_id')::uuid;
  if c.id is null or c.research_status<>'researching' or c.approved_at is null then return null; end if;
  if (select count(*) from public.apollo_candidates where discovery_query->>'campaign_id'=c.id::text)>=c.candidate_limit then return null; end if;
  return new;
end
$$;
revoke all on function automation.enforce_campaign_candidate_limit() from public,anon,authenticated;
create trigger apollo_campaign_candidate_limit before insert on public.apollo_candidates
for each row execute function automation.enforce_campaign_candidate_limit();
