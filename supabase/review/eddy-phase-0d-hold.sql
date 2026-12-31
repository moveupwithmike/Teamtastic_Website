-- Safety rollback. Load in a new transaction. Explicit invocation required.
-- The old functions could promote an inquiry to won and enroll a contact.
-- Pause only these two paths, keeping all evidence, privileges and schedules.
create function pg_temp.hold_eddy_rebooking() returns void
language plpgsql security invoker set search_path='' as $hold$
begin
  perform set_config('lock_timeout','3s',true);
  if not exists(select from public.system_config where id and outbound_mode='off'
                and not sequence_followups_enabled and not warm_relationship_signals_enabled)
    or exists (
      select from (values
        ('automation.on_client_event_completed()'::regprocedure,'17290cc2924b961c630d41663cb69c8c'),
        ('automation.process_rebooking_eligibilities(integer)'::regprocedure,'94c4f87e1ec80a5214e31e098fc38f9d')
      ) expected(proc,body_hash) join pg_proc p on p.oid=expected.proc
      where md5(p.prosrc)<>expected.body_hash or p.prosecdef or p.proowner<>current_user::regrole
        or exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
                  where a.grantee<>p.proowner)
    ) then raise exception 'Unexpected rebooking definitions, owner, grants or outreach settings'; end if;

  create or replace function automation.on_client_event_completed()
    returns trigger language plpgsql security invoker set search_path='' as $$begin return new; end;$$;
  create or replace function automation.process_rebooking_eligibilities(p_limit integer default 25)
    returns integer language sql security invoker set search_path='' as $$select 0$$;
end $hold$;
