-- Restore the canonical pre-launch state; retain authorization, draft status, codes and other game types.
CREATE OR REPLACE FUNCTION public.create_hosted_event(p_event jsonb, p_teams jsonb DEFAULT '[]'::jsonb, p_rounds jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_event public.events%rowtype;
  v_team jsonb;
  v_round jsonb;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if not exists (
    select 1 from public.users u
    where u.id = v_user_id and u.active and u.role in ('admin', 'host')
  ) then
    raise exception using errcode = '42501', message = 'Active host or admin access required';
  end if;
  if length(btrim(coalesce(p_event->>'title', ''))) < 1 then
    raise exception using errcode = '22023', message = 'Title is required';
  end if;
  if jsonb_typeof(coalesce(p_teams, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_rounds, '[]'::jsonb)) <> 'array' then
    raise exception using errcode = '22023', message = 'Teams and rounds must be arrays';
  end if;

  -- Authoritative draft insert: server-generated codes, same generator as the
  -- lifecycle. NOT lobby; a draft cannot be lobbied/started without publish.
  insert into public.events(
    host_id, host_code, code, support_code, cohost_code, spectator_code,
    title, status, client_id, target_completion_time, settings, event_type, mode,
    lifecycle_version
  ) values (
    v_user_id,
    private.generate_event_code(12), private.generate_event_code(10),
    private.generate_event_code(12), private.generate_event_code(12), private.generate_event_code(10),
    btrim(p_event->>'title'), 'draft',
    nullif(p_event->>'client_id', '')::uuid,
    greatest(15, least(480, coalesce((p_event->>'target_completion_time')::integer, 60))),
    coalesce(p_event->'settings', '{}'::jsonb),
    coalesce(nullif(p_event->>'event_type', ''), 'trivia'),
    coalesce(nullif(p_event->>'mode', ''), 'individual'),
    1
  ) returning * into v_event;

  for v_team in select value from jsonb_array_elements(coalesce(p_teams, '[]'::jsonb)) loop
    if length(btrim(coalesce(v_team->>'name', ''))) < 1 then
      raise exception using errcode = '22023', message = 'Every team requires a name';
    end if;
    insert into public.teams(event_id, name, color, icon, score)
    values (v_event.id, btrim(v_team->>'name'), nullif(v_team->>'color', ''),
            nullif(v_team->>'icon', ''), greatest(0, coalesce((v_team->>'score')::integer, 0)));
  end loop;

  for v_round in select value from jsonb_array_elements(coalesce(p_rounds, '[]'::jsonb)) loop
    if length(btrim(coalesce(v_round->>'title', ''))) < 1
       or length(btrim(coalesce(v_round->>'type', ''))) < 1 then
      raise exception using errcode = '22023', message = 'Every round requires a title and type';
    end if;
    insert into public.rounds(event_id, template_id, title, type, "order", content, settings, thumbnail_url)
    values (v_event.id, nullif(v_round->>'template_id', '')::uuid,
            btrim(v_round->>'title'), btrim(v_round->>'type'),
            greatest(1, coalesce((v_round->>'order')::integer, 1)),
            coalesce(v_round->'content', '{}'::jsonb),
            coalesce(v_round->'settings', '{}'::jsonb), nullif(v_round->>'thumbnail_url', ''));
  end loop;

  -- A new Trivia draft is pre-launch. Host setup uses effective phase to
  -- distinguish drafts from introductions whose game has already launched.
  insert into public.round_states(event_id, phase, current_question_index, game_state)
  values (v_event.id, 'intro', 0,
    case when v_event.event_type='trivia'
      then '{"ui_phase":"grand_lobby","lobby_open":false}'::jsonb
      else '{}'::jsonb end);

  -- Preserve the legacy RPC response shape expected by CreateGame and
  -- GameBuilder: the event itself is the top-level object. Its status is now
  -- draft, while callers can continue reading result.id without a rollout
  -- compatibility break.
  return to_jsonb(v_event);
end;
$function$
