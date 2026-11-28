-- Canonical Games request conversion already owns admin authorization and the
-- deal transition. Keep the Website's handoff/conversion references in step.
create function private.sync_commercial_event_links()
returns trigger language plpgsql security definer set search_path='' as $$
declare target public.events%rowtype;
begin
  if new.converted_event_id is null or new.converted_event_id is not distinct from old.converted_event_id then return new; end if;
  if coalesce(auth.jwt()->>'role','')<>'service_role' and not private.has_backoffice_role(array['admin']) then
    raise exception 'Operations authorization required' using errcode='42501';
  end if;
  select * into strict target from public.events where id=new.converted_event_id;
  if target.client_id is distinct from new.client_id then raise exception 'Event and request must belong to the same client'; end if;
  update public.commercial_handoffs set event_id=target.id,
    status=case when status in ('ready_for_operations','handed_off','operations_review') then 'draft_event_created' else status end,
    updated_at=now() where event_request_id=new.id and client_id=new.client_id;
  update public.client_conversions set event_id=target.id,status='converted',updated_at=now(),
    decision=decision||jsonb_build_object('delivery_event_linked',true)
    where decision->>'event_request_id'=new.id::text and client_id=new.client_id;
  return new;
end
$$;
revoke all on function private.sync_commercial_event_links() from public,anon,authenticated,service_role;
create trigger event_requests_sync_commercial_links after update of converted_event_id on public.event_requests
for each row execute function private.sync_commercial_event_links();
