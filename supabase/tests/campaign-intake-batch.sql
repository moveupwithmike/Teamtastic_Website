-- Bounded launch rehearsal. All records and queued webhooks roll back.
begin;
set local role service_role;
do $$
declare token text:=gen_random_uuid()::text; l uuid; p uuid; i integer; ids uuid[]:='{}';
begin
  for i in 1..20 loop
    l:=gen_random_uuid();
    insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,audience_type,context)
    values(l,gen_random_uuid(),'Batch inquiry QA','batch-'||i||'-'||token||'@example.invalid',
      'batch-'||i||'-'||token||'@example.invalid','event_quiz','corporate','{"synthetic_test":true}');
    p:=public.sync_inbound_lead(l);
    if p is distinct from public.sync_inbound_lead(l) then raise exception 'Batch retry duplicated a prospect'; end if;
    ids:=array_append(ids,l);
  end loop;
  if (select count(*) from public.leads where id=any(ids) and prospect_id is not null)<>20 then raise exception 'Batch CRM links missing'; end if;
  if (select count(*) from public.notification_deliveries where lead_id=any(ids) and attempts=0 and provider_message_id is null)<>40 then raise exception 'Batch notification outbox incorrect'; end if;
  if (select count(*) from public.tasks where source in(select 'inbound_lead:'||x::text from unnest(ids)x) and assigned_to='michael' and due_at is not null)<>20 then raise exception 'Batch owner tasks incorrect'; end if;
end $$;
rollback;
