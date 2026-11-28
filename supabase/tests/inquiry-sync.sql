-- Runs with real production privileges, but rolls back all fixture records and
-- queued pg_net work. Does not send email or leave synthetic sales activity.
begin;
set local role service_role;
do $$
declare
  inquiry_id uuid:=gen_random_uuid();
  second_id uuid:=gen_random_uuid();
  person_id uuid;
  test_email text:='inquiry-sync-'||gen_random_uuid()||'@example.invalid';
  task_id uuid;
begin
  insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,audience_type,context)
  values(inquiry_id,gen_random_uuid(),'Atomic inquiry QA',test_email,test_email,'event_quiz','corporate','{"synthetic_test":true}');
  person_id:=public.sync_inbound_lead(inquiry_id);
  if person_id is distinct from public.sync_inbound_lead(inquiry_id) then raise exception 'Retry changed prospect'; end if;
  if (select prospect_id from public.leads where id=inquiry_id) is distinct from person_id then raise exception 'Missing CRM link'; end if;
  if (select count(*) from public.tasks where source='inbound_lead:'||inquiry_id)<>1 then raise exception 'Duplicate/missing task'; end if;
  select id into task_id from public.tasks where source='inbound_lead:'||inquiry_id and assigned_to='michael' and due_at is not null;
  if task_id is null then raise exception 'Unowned or undated task'; end if;
  if (select count(*) from public.notification_deliveries where lead_id=inquiry_id)<>2 then raise exception 'Missing outbox'; end if;
  insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,audience_type,context)
  values(second_id,gen_random_uuid(),'Private inquiry QA',test_email,test_email,'michael_family_concierge','family','{"synthetic_test":true}');
  if public.sync_inbound_lead(second_id) is distinct from person_id then raise exception 'Same email created second prospect'; end if;
  if (select audience_type from public.prospects where id=person_id)<>'mixed' then raise exception 'Audience routing lost'; end if;
  if (select classification from public.production_record_classification_status where record_type='lead' and record_id=inquiry_id)<>'test_qa' then raise exception 'QA polluted reporting'; end if;
end
$$;
rollback;
