-- Clients request an event; only trusted staff/server conversion may resolve it.
-- Preserve legacy callers that omit requested_by_contact_id.
alter policy "Client contacts can create event requests for their client"
on public.event_requests
with check (
  coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false
  and status = 'pending'
  and converted_event_id is null
  and deal_id is null
  and exists (
    select 1 from public.client_contacts cc
    where cc.client_id = event_requests.client_id
      and cc.user_id = (select auth.uid())
      and (event_requests.requested_by_contact_id is null
        or event_requests.requested_by_contact_id = cc.id)
  )
);
