-- Recovery is independent of readiness. All changes require an explicit server action.
-- This migration installs controls only. No switch is changed at installation.
create function public.recover_eddy_b2b_launch(p_action text, p_actor text, p_reason text)
returns jsonb language plpgsql security invoker set search_path='' as $recovery$
declare
  s public.b2b_launch_state%rowtype;
  c public.system_config%rowtype;
  prior jsonb;
  before_flags jsonb;
  after_flags jsonb;
  target text;
  keys text[] := array['master_enabled','gmail_ingestion_enabled','daily_report_enabled',
    'proposal_email_enabled','prospecting_enabled','sequence_followups_enabled','outbound_auto_paused'];
begin
  if p_action is null or p_action not in ('pause','rollback') or nullif(btrim(p_actor),'') is null then
    return jsonb_build_object('changed',false,'reason','invalid_action');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b2b-controlled-launch',1));
  select * into s from public.b2b_launch_state where id for update;
  if not found then raise exception 'launch_state_unavailable'; end if;
  select * into c from public.system_config where id for update;
  if not found then raise exception 'launch_config_unavailable'; end if;
  select jsonb_object_agg(k, to_jsonb(c)->k) into before_flags
    from unnest(keys || array['daily_prospecting_cap']) as field(k);

  if p_action='pause' then
    -- The stored phase can drift from the live flags. Always cut power.
    target := 'paused';
    update public.system_config set master_enabled=false,proposal_email_enabled=false,
      prospecting_enabled=false,sequence_followups_enabled=false,
      updated_by=p_actor,updated_at=now() where id returning * into strict c;
  else
    target := 'rolled_back';
    prior := s.prior_config;
    -- Check raw JSON BEFORE conversion. Boolean-like strings and integers are invalid.
    if jsonb_typeof(prior) is distinct from 'object'
      or exists(select 1 from unnest(keys) as field(k) where jsonb_typeof(prior->k) is distinct from 'boolean')
      or jsonb_typeof(prior->'daily_prospecting_cap') is distinct from 'number'
      or (prior->>'daily_prospecting_cap') !~ '^(0|[1-9][0-9]{0,2})$' then
      return jsonb_build_object('changed',false,'reason','rollback_snapshot_invalid');
    end if;
    if (prior->>'daily_prospecting_cap')::integer>500
      or s.launched_at is null or s.phase in ('off','rolled_back')
      or not exists(select 1 from public.b2b_launch_history h where h.action='begin_pilot'
        and h.to_phase='inbound_pilot' and h.created_at=s.launched_at and h.actor=s.launched_by
        and h.before_config=prior) then
      return jsonb_build_object('changed',false,'reason','rollback_snapshot_invalid');
    end if;
    if not (prior @> '{"proposal_email_enabled":false,"prospecting_enabled":false,"sequence_followups_enabled":false}')
      or (not c.master_enabled and prior @> '{"master_enabled":true}')
      or (c.outbound_auto_paused and prior @> '{"outbound_auto_paused":false}') then
      return jsonb_build_object('changed',false,'reason','unsafe_rollback_requires_review');
    end if;
    -- Preserve current ingestion, internal reports, caps, campaigns and unrelated settings.
    update public.system_config set master_enabled=(prior->>'master_enabled')::boolean,
      proposal_email_enabled=false,prospecting_enabled=false,sequence_followups_enabled=false,
      outbound_auto_paused=(prior->>'outbound_auto_paused')::boolean,
      updated_by=p_actor,updated_at=now() where id returning * into strict c;
  end if;

  select jsonb_object_agg(k, to_jsonb(c)->k) into after_flags
    from unnest(keys || array['daily_prospecting_cap']) as field(k);
  if not coalesce(after_flags @> '{"proposal_email_enabled":false,"prospecting_enabled":false,"sequence_followups_enabled":false}'
      and (before_flags @> '{"outbound_auto_paused":false}' or after_flags @> '{"outbound_auto_paused":true}')
      and (after_flags @> '{"master_enabled":false}' or (p_action='rollback' and before_flags @> '{"master_enabled":true}'))
      and after_flags->'gmail_ingestion_enabled'=before_flags->'gmail_ingestion_enabled'
      and after_flags->'daily_report_enabled'=before_flags->'daily_report_enabled'
      and after_flags->'daily_prospecting_cap'=before_flags->'daily_prospecting_cap', false) then
    raise exception 'unsafe_recovery_result';
  end if;
  update public.b2b_launch_state set phase=target,paused_at=now(),paused_by=p_actor,
    pause_reason=coalesce(nullif(btrim(p_reason),''),target),updated_at=now(),updated_by=p_actor where id;
  if not found then raise exception 'launch_state_unavailable'; end if;
  insert into public.b2b_launch_history(action,from_phase,to_phase,actor,reason,before_config,after_config)
    values(p_action,s.phase,target,p_actor,p_reason,before_flags,after_flags);
  if not found then raise exception 'launch_history_unavailable'; end if;
  return jsonb_build_object('version',1,'changed',true,'phase',target,'previous_phase',s.phase,
    'config',after_flags);
end;
$recovery$;
revoke all on function public.recover_eddy_b2b_launch(text,text,text) from public,anon,authenticated;
grant execute on function public.recover_eddy_b2b_launch(text,text,text) to service_role;

-- Preserve all installed positive transition checks, including campaign amendments.
-- Redirect callers of the old signature BEFORE any readiness reads and remove both
-- former recovery branches. Abort on unexpected legacy shape instead of guessing.
do $patch$
declare
  definition text := pg_get_functiondef('public.transition_b2b_launch(text,text,text,integer)'::regprocedure);
  anchor text := $anchor$perform pg_advisory_xact_lock(hashtextextended('b2b-controlled-launch',1));$anchor$;
  cut text := $cut$elsif p_action='pause' then$cut$;
  tail text := $tail$else return jsonb_build_object('changed',false,'reason','unknown_action');$tail$;
  route text := $route$if p_action in ('pause','rollback') then
    return public.recover_eddy_b2b_launch(p_action,p_actor,p_reason);
  end if;
  $route$;
begin
  if definition is null or cardinality(string_to_array(definition,anchor))<>2
    or cardinality(string_to_array(definition,cut))<>2 or cardinality(string_to_array(definition,tail))<>2
    or strpos(definition,anchor)>=strpos(definition,'v_gate := public.get_launch_readiness();')
    or strpos(definition,cut)<=strpos(definition,anchor)
    or strpos(definition,tail)<=strpos(definition,cut)
    or strpos(definition,'v_to:=''controlled_scale'';')=0
    or strpos(definition,'v_to:=''controlled_scale'';')>=strpos(definition,cut)
    or strpos(definition,'final_certification_required')=0
    or strpos(definition,'elsif p_action=''rollback'' then')<=strpos(definition,cut)
    or strpos(definition,'elsif p_action=''rollback'' then')>=strpos(definition,tail) then
    raise exception 'Unexpected launch function. Inspect source before installing recovery controls.';
  end if;
  definition := left(definition,strpos(definition,cut)-1) || substr(definition,strpos(definition,tail));
  execute replace(definition,anchor,route||anchor);
end;
$patch$;
revoke all on function public.transition_b2b_launch(text,text,text,integer) from public,anon,authenticated;
grant execute on function public.transition_b2b_launch(text,text,text,integer) to service_role;

-- Restrict ordinary service-client updates as well as UI controls. Existing launch
-- functions mark their approved, transaction-local writes. This marker is not a
-- substitute for DB privileges. Never grant untrusted roles arbitrary SQL access.
create function automation.eddy_control_launch_switches() returns trigger
language plpgsql security invoker set search_path='' as $switches$
begin
  if (new.master_enabled and not old.master_enabled
      or new.proposal_email_enabled and not old.proposal_email_enabled
      or new.prospecting_enabled and not old.prospecting_enabled
      or new.sequence_followups_enabled and not old.sequence_followups_enabled
      or new.daily_prospecting_cap>old.daily_prospecting_cap)
    and current_setting('teamtastic.launch_transition',true) is distinct from 'on' then
    raise exception 'controlled_activation_required';
  end if;
  -- A positive transition authorizes exactly one settings write. Do not
  -- let later statements in the same transaction inherit that authority.
  if current_setting('teamtastic.launch_transition',true)='on' then
    perform set_config('teamtastic.launch_transition','off',true);
  end if;
  if old.outbound_auto_paused and not new.outbound_auto_paused and
    (current_setting('teamtastic.eddy_reviewed_resume',true) is distinct from 'on'
      or new.proposal_email_enabled or new.prospecting_enabled or new.sequence_followups_enabled) then
    raise exception 'reviewed_resume_required';
  end if;
  return new;
end;
$switches$;
revoke all on function automation.eddy_control_launch_switches() from public,anon,authenticated,service_role;
create trigger eddy_control_launch_switches before update on public.system_config
for each row execute function automation.eddy_control_launch_switches();

-- Clear a deliverability hold only while customer outreach is off. Enabling delivery
-- still requires a separate controlled transition. Never call a provider here.
create function public.eddy_reviewed_resume(p_actor text,p_review jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $resume$
declare c public.system_config%rowtype; health jsonb;
begin
  if nullif(btrim(p_actor),'') is null or p_review is distinct from
    '{"domains_confirmed":true,"failures_reviewed":true,"suppressions_reviewed":true}'::jsonb then
    return jsonb_build_object('changed',false,'reason','resume_checklist_required');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('b2b-controlled-launch',1));
  select * into c from public.system_config where id for update;
  if not found or not c.outbound_auto_paused or c.proposal_email_enabled
    or c.prospecting_enabled or c.sequence_followups_enabled then
    return jsonb_build_object('changed',false,'reason','resume_requires_off');
  end if;
  health := public.check_outbound_deliverability();
  if not coalesce(health @> '{"paused":false}'::jsonb and
    jsonb_typeof(health->'bounce_rate')='number' and jsonb_typeof(health->'complaint_rate')='number',false) then
    return jsonb_build_object('changed',false,'reason','threshold_still_exceeded');
  end if;
  if (health->>'bounce_rate')::numeric not between 0 and 1 or (health->>'complaint_rate')::numeric not between 0 and 1
    or (health->>'bounce_rate')::numeric >= 0.05 or (health->>'complaint_rate')::numeric >= 0.001 then
    return jsonb_build_object('changed',false,'reason','threshold_still_exceeded');
  end if;
  perform set_config('teamtastic.eddy_reviewed_resume','on',true);
  update public.system_config set outbound_auto_paused=false,updated_at=now(),updated_by=p_actor
    where id and outbound_auto_paused returning * into strict c;
  perform set_config('teamtastic.eddy_reviewed_resume','off',true);
  if c.outbound_auto_paused then raise exception 'reviewed_resume_required'; end if;
  insert into public.agent_log(agent_name,action,outcome,decision)
    values('office','reviewed_deliverability_resume','completed',jsonb_build_object('actor',p_actor,'review',p_review));
  return jsonb_build_object('version',1,'changed',true,'outbound_auto_paused',false);
end;
$resume$;
revoke all on function public.eddy_reviewed_resume(text,jsonb) from public,anon,authenticated;
grant execute on function public.eddy_reviewed_resume(text,jsonb) to service_role;

-- Some baselines define the named sign-off guard without binding it to the
-- certificate table. Preserve an equivalent active binding when present.
do $binding$
begin
  if not exists (
    select 1 from pg_catalog.pg_trigger t
    where t.tgrelid='public.final_production_certifications'::regclass
      and t.tgfoid='automation.enforce_final_certification_completion()'::regprocedure
      and not t.tgisinternal and t.tgenabled in ('O','A')
      and (t.tgtype::integer & 23)=23
      and t.tgqual is null and t.tgattr=''::int2vector
  ) then
    create trigger eddy_named_certification_required
      before insert or update on public.final_production_certifications
      for each row execute function automation.enforce_final_certification_completion();
  end if;
end;
$binding$;

-- The legacy RPC sets a transaction-local sign-off marker. Even inside
-- that transaction, never permit a second write to change the signed record.
-- Unrelated foreign keys may still be cleared by their normal constraints.
create function automation.eddy_protect_signed_certificate() returns trigger
language plpgsql security invoker set search_path='' as $signed$
begin
  if row(new.id,new.status,new.signed_off_by,new.signed_off_at,new.signed_off_state,
         new.started_at,new.observation_ends_at,new.completed_at,new.preflight_evidence,new.latest_checks)
    is distinct from
     row(old.id,old.status,old.signed_off_by,old.signed_off_at,old.signed_off_state,
         old.started_at,old.observation_ends_at,old.completed_at,old.preflight_evidence,old.latest_checks) then
    raise exception 'signed_certification_immutable';
  end if;
  return new;
end;
$signed$;
revoke all on function automation.eddy_protect_signed_certificate() from public,anon,authenticated,service_role;
create trigger eddy_keep_signed_certification before update on public.final_production_certifications
  for each row when (old.status='passed') execute function automation.eddy_protect_signed_certificate();
