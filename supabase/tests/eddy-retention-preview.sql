-- Fictional data, transaction rolled back. Never run against a shared database.
\ir fixtures/eddy-retention.sql
\ir ../migrations/20270101023500_eddy_retention_timing.sql
alter table public.messages add from_address text, add to_addresses text[], add cc_addresses text[], add updated_at timestamptz;
create table public.mailbox_sync_state(provider text,status text,last_synced_at timestamptz);
grant select on public.mailbox_sync_state to service_role;
\ir ../migrations/20270101135105_eddy_retention_preview.sql

do $$begin
  if exists(select from (values ('anon'),('authenticated'),('service_role')) x(r)
    where has_table_privilege(r,'eddy_review.preview_evidence','select,insert,update,delete')
      or has_table_privilege(r,'eddy_review.historical_contacts','select')
      or (r<>'service_role' and (has_function_privilege(r,'public.get_eddy_retention_preview(uuid,text,uuid)','execute')
        or has_function_privilege(r,'automation.eddy_preview_check(uuid,text,uuid,uuid)','execute'))))
    or exists(select from pg_proc where proname='get_eddy_retention_preview' and (prosecdef or provolatile<>'s'))
    then raise exception 'Preview access escaped'; end if;
end $$;
create function pg_temp.check_preview(k text,s uuid,expected text) returns void language plpgsql as $$
declare payload jsonb;
begin
  set local role service_role;
  payload:=public.get_eddy_retention_preview('11111111-1111-4111-8111-111111111111',k,s);
  reset role;
  if payload->>'decision' is distinct from expected or payload::text ~ '(@|permission_reference|digest|work_email)'
    or (expected='verified' and (payload#>>'{timing,rows,0,id}' is distinct from s::text or payload->>'person' is null))
    or (expected<>'verified' and payload<>jsonb_build_object('decision',expected))
    then raise exception 'Expected %, got %',expected,payload; end if;
end $$;
select pg_temp.sale(100) as e \gset
update events set event_timezone='America/Toronto' where id=:'e';
select automation.process_rebooking_eligibilities();
select r.id as source,d.prospect_id as p from rebooking_eligibilities r join deals d on r.completed_deal_id=d.id \gset
update prospects set full_name='Jordan Example' where id=:'p';
select pg_temp.check_preview('customer',:'source','mailbox');
insert into mailbox_sync_state values('gmail','healthy',now());
select pg_temp.check_preview('customer',:'source','permission');
insert into eddy_review.preview_evidence(owner_id,kind,source_id,prospect_id,address_digest,
  permission_reference,permission_at,expires_at,history_checked_at)
select '11111111-1111-4111-8111-111111111111','customer',:'source',id,sha256(convert_to(email_normalized,'UTF8')),
  gen_random_uuid(),now()-interval '1 day',now()+interval '1 day',now() from prospects where id=:'p';
select pg_temp.check_preview('customer',:'source','verified');
select pg_temp.check_preview('lost',:'source','changed');
savepoint clean;
update eddy_review.preview_evidence set revoked_at=now();
select pg_temp.check_preview('customer',:'source','permission');
rollback to clean;
update eddy_review.preview_evidence set owner_id=gen_random_uuid();
select pg_temp.check_preview('customer',:'source','permission');
rollback to clean;
update eddy_review.preview_evidence set history_checked_at=now()-interval '2 hours';
select pg_temp.check_preview('customer',:'source','history');
rollback to clean;
update mailbox_sync_state set last_synced_at=now()-interval '2 hours';
select pg_temp.check_preview('customer',:'source','mailbox');
rollback to clean;
insert into messages(prospect_id,direction,received_at,classification) values(:'p','inbound',now()-interval '120 days','out_of_office');
select pg_temp.check_preview('customer',:'source','history');
rollback to clean;
insert into messages(prospect_id,direction,sent_at) values(:'p','outbound',now());
select pg_temp.check_preview('customer',:'source','history');
rollback to clean;
insert into messages(direction,to_addresses) select 'outbound',array[upper(email)] from prospects;
select pg_temp.check_preview('customer',:'source','history');
rollback to clean;
insert into messages(prospect_id,direction,sent_at,status) values(:'p','outbound',now()-interval '10 days','bounced');
select pg_temp.check_preview('customer',:'source','history');
rollback to clean;
insert into proposals(prospect_id,status) values(:'p','declined');
select pg_temp.check_preview('customer',:'source','competing');
rollback to clean;
insert into outreach_drafts(prospect_id,status) values(:'p','review');
select pg_temp.check_preview('customer',:'source','competing');
rollback to clean;
insert into sales_response_drafts(recipient_email,status) select email,'draft' from prospects;
select pg_temp.check_preview('customer',:'source','competing');
rollback to clean;
insert into suppression_list select email from prospects;
select pg_temp.check_preview('customer',:'source','changed');
rollback to clean;
insert into eddy_review.historical_contacts(workbook_sha256,source_row,work_email,record_date,source_status,evidence_match)
  select repeat('a',64),8,email,current_date,'Verify details','email' from prospects;
select pg_temp.check_preview('customer',:'source','identity');
rollback to clean;
update deals set refund_status='pending';
select pg_temp.check_preview('customer',:'source','changed');
rollback to clean;
insert into private.operations_issues values(:'e','open');
select pg_temp.check_preview('customer',:'source','changed');
rollback to clean;
insert into prospects(id,full_name,status,email,email_normalized,created_at)
  values(gen_random_uuid(),'Avery Example','qualified','loss@example.invalid','loss@example.invalid',now()-interval '200 days')
  returning id as person \gset
insert into deals(id,prospect_id,stage,outcome,lost_at,lost_reason,created_at)
  values(gen_random_uuid(),:'person','closed_lost','lost',now()-interval '100 days','Budget',now()-interval '180 days')
  returning id as loss \gset
insert into production_record_classification_status(record_type,record_id,classification)
  values ('prospect',:'person','production'),('deal',:'loss','production');
select pg_temp.check_preview('lost',:'loss','permission');
update eddy_review.preview_evidence set kind='lost',source_id=:'loss',prospect_id=:'person',
  address_digest=sha256(convert_to('loss@example.invalid','UTF8'));
select pg_temp.check_preview('lost',:'loss','verified');
update deals set next_action_due_at=now()+interval '1 day' where id=:'loss';
select pg_temp.check_preview('lost',:'loss','changed');
do $$begin
  if exists(select from outreach_drafts) or exists(select from sales_response_drafts)
     or exists(select from messages) or exists(select from sequence_enrollments) or exists(select from tasks)
    then raise exception 'Unexpected write'; end if;
end $$;
rollback;
