-- Operational rollback only; reopens confirmed permission gaps. Not a default teardown.
alter policy "Admins manage booking change requests" on public."booking_change_requests" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));
alter policy "Admins manage client contacts" on public."client_contacts" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));
alter policy "Admins manage saved event packages" on public."client_saved_event_packages" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));
alter policy "Allow admin manage clients" on public."clients" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = auth.uid()) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = auth.uid()) AND (u.role = 'admin'::text)))));
alter policy "Admins manage event attendees" on public."event_attendees" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));
alter policy "Admins can read event feedback" on public."event_feedback" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));
alter policy "Admins manage event requests" on public."event_requests" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));
alter policy "Allow admin read/write" on public."leads" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));
CREATE OR REPLACE FUNCTION private.finalize_event_request_conversion(p_request_id uuid, p_event_id uuid, p_expected_version timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(request_id uuid, event_id uuid, deal_id uuid, deal_link_outcome text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_request public.event_requests%rowtype;
  v_event public.events%rowtype;
begin
  if auth.uid() is null or not exists (
    select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_request from public.event_requests where id = p_request_id for update;
  if v_request.id is null then raise exception 'Event request not found'; end if;
  if v_request.converted_event_id is not null then
    if v_request.converted_event_id is distinct from p_event_id then
      raise exception 'Event request already converted';
    end if;
    select * into v_event from public.events where id = p_event_id for update;
    if v_event.id is null then raise exception 'Event not found'; end if;
    if v_event.client_id is distinct from v_request.client_id then
      raise exception 'Event and request must belong to the same client';
    end if;
    if v_request.deal_id is not null and not exists (
      select 1 from public.deals d where d.id = v_request.deal_id
        and d.client_id = v_request.client_id and d.event_id = v_event.id
    ) then
      raise exception 'Linked deal does not match the converted event';
    end if;
    -- A retry of the same committed link is read-only, even with its old version.
    return query select v_request.id, v_event.id, v_request.deal_id,
      case when v_request.deal_id is null then 'unlinked' else 'linked' end;
    return;
  end if;
  if p_expected_version is not null and v_request.updated_at is distinct from p_expected_version then
    raise exception 'Event request changed; refresh and try again' using errcode = '40001';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null then raise exception 'Event not found'; end if;
  if v_event.client_id is distinct from v_request.client_id then
    raise exception 'Event and request must belong to the same client';
  end if;

  update public.event_requests
  set status = 'converted', converted_event_id = v_event.id, updated_at = now()
  where id = v_request.id;

  if v_request.deal_id is not null then
    update public.deals d
    set event_id = v_event.id,
        client_id = coalesce(d.client_id, v_request.client_id),
        stage = case when automation.deal_stage_rank(d.stage) < 90 then 'event_scheduled' else d.stage end,
        stage_source = case when automation.deal_stage_rank(d.stage) < 90 then 'event_request_conversion' else d.stage_source end,
        stage_source_id = case when automation.deal_stage_rank(d.stage) < 90 then v_request.id::text else d.stage_source_id end,
        next_action = case when automation.deal_stage_rank(d.stage) < 90 then 'Complete client onboarding and confirm event readiness' else d.next_action end,
        next_action_due_at = case when automation.deal_stage_rank(d.stage) < 90 then now() else d.next_action_due_at end,
        updated_at = now()
    where d.id = v_request.deal_id
      and (d.client_id is null or d.client_id = v_request.client_id);
    if not found then raise exception 'Linked deal does not belong to this client'; end if;
  end if;

  return query select v_request.id, v_event.id, v_request.deal_id,
    case when v_request.deal_id is null then 'unlinked' else 'linked' end;
end;
$function$;

CREATE OR REPLACE FUNCTION private.get_lead_conversion_deals(p_lead_id uuid)
 RETURNS TABLE(id uuid, title text, stage text, outcome text, prospect_id uuid, expected_value numeric, currency text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select d.id, d.title, d.stage, d.outcome, d.prospect_id, d.expected_value, d.currency
  from public.leads l
  join public.deals d on d.prospect_id = l.prospect_id
  where l.id = p_lead_id
    and exists (
      select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'
    )
  order by (d.outcome = 'open') desc, d.updated_at desc
$function$;

alter policy "Client contacts can create event requests for their client" on public.event_requests with check (exists(select 1 from public.client_contacts cc where cc.client_id=event_requests.client_id and cc.user_id=auth.uid()));
