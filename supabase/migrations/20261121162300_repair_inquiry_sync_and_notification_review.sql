-- Keep CRM linkage and its owned next action in one transaction. Serialize by
-- email and lead so webhook/cron retries cannot create duplicate review tasks.
create function public.sync_inbound_lead(p_lead_id uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  inquiry public.leads%rowtype;
  person public.prospects%rowtype;
  normalized_email text;
  audience text;
begin
  select * into strict inquiry from public.leads where id=p_lead_id;
  normalized_email:=lower(trim(inquiry.email));
  perform pg_advisory_xact_lock(hashtextextended('inbound-email:'||normalized_email,0));
  select * into strict inquiry from public.leads where id=p_lead_id for update;
  audience:=case when inquiry.audience_type in ('family','friends','other_private_event')
    then inquiry.audience_type else 'corporate' end;

  insert into public.prospects(full_name,email,phone,source,status,audience_type,last_inbound_at,metadata)
  values(inquiry.name,normalized_email,inquiry.phone,'inbound','new',audience,inquiry.created_at,
    jsonb_build_object('first_lead_source',inquiry.lead_source))
  on conflict(email_normalized) where email_normalized is not null do update set
    full_name=case when excluded.last_inbound_at >= coalesce(prospects.last_inbound_at,'-infinity')
      then excluded.full_name else prospects.full_name end,
    phone=coalesce(excluded.phone,prospects.phone),
    last_inbound_at=greatest(prospects.last_inbound_at,excluded.last_inbound_at),
    audience_type=case when prospects.audience_type=excluded.audience_type then prospects.audience_type else 'mixed' end
  returning * into person;

  if inquiry.prospect_id is distinct from person.id then
    update public.leads set prospect_id=person.id where id=inquiry.id;
  end if;
  if not exists(select 1 from public.tasks where source='inbound_lead:'||inquiry.id) then
    insert into public.tasks(prospect_id,title,description,priority,due_at,assigned_to,source,fingerprint)
    values(person.id,'Review inbound lead: '||inquiry.name,
      'Source: '||inquiry.lead_source||'. '||case when audience='corporate'
        then 'Company: '||coalesce(inquiry.company,'Not provided')
        else 'Private group: '||coalesce(inquiry.group_name,'Not provided') end||'.',
      'high',inquiry.created_at+interval '15 minutes','michael',
      'inbound_lead:'||inquiry.id,'inbound-lead-review:'||inquiry.id)
    on conflict(fingerprint) where fingerprint is not null do nothing;
  end if;
  return person.id;
end
$$;
revoke all on function public.sync_inbound_lead(uuid) from public,anon,authenticated;
grant execute on function public.sync_inbound_lead(uuid) to service_role;

-- These four pre-repair customer confirmations are several days late. Keep
-- the inquiries/tasks intact and require a human review before any resend.
update public.notification_deliveries set status='review_required',
  last_error='Pre-repair backlog: review the conversation before sending a delayed confirmation.',updated_at=now()
where notification_type='customer_confirmation' and status in ('pending','failed')
  and lead_id in ('1dd2b5e8-8bcd-442c-866a-625da5aed6c3','5c131284-d7c7-4d83-924e-a196568a1a5f',
    '20f85ef8-733c-40b7-ada4-dc81abc209e8','43f75ae0-076b-4d5a-b2c7-2f5d05b20113');
