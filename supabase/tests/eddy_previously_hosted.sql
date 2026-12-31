-- Local integration test. All fixture writes roll back.
begin;
do $test$
declare
  role_name text;
  original_queue jsonb := public.get_daily_action_queue();
  projected integer;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_table_privilege(role_name,'public.eddy_previously_hosted','select') <> (role_name='service_role')
      or has_table_privilege(role_name,'public.eddy_previously_hosted','insert,update,delete')
      or has_any_column_privilege(role_name,'eddy_review.hosted_evidence','insert,update')
      or has_table_privilege(role_name,'eddy_review.hosted_evidence','delete')
      or has_schema_privilege(role_name,'eddy_review','usage')
      or has_column_privilege(role_name,'eddy_review.historical_contacts','work_email','select')
      or has_any_column_privilege(role_name,'eddy_review.historical_contacts','insert,update')
    then raise exception 'Unexpected access for %', role_name; end if;
  end loop;
  select count(*) into projected from public.eddy_previously_hosted;
  insert into eddy_review.historical_contacts
    (workbook_sha256, source_row, source_status, record_date, evidence_match, review_status)
  values (repeat('a',64),90001,'Verify details','2024-12-02','email','pending'),
    ('ab5b0f555971bf85b1d269a7336bcf364bab63d1ddb6a2d0199e34422d75b062',90002,'On hold','2024-12-02','name','hold'),
    ('ab5b0f555971bf85b1d269a7336bcf364bab63d1ddb6a2d0199e34422d75b062',90003,'Verify details','2026-02-11','email','pending');
  insert into eddy_review.hosted_evidence (workbook_sha256, source_row, role_signal)
  values ('ab5b0f555971bf85b1d269a7336bcf364bab63d1ddb6a2d0199e34422d75b062',90002,'booking');
  if (select count(*) from public.eddy_previously_hosted) <> projected + 1
    or not exists(select from public.eddy_previously_hosted where source_row=90002 and review_status='hold' and role_signal='booking')
    or public.get_daily_action_queue() is distinct from original_queue
  then raise exception 'Batch filter, hold or pipeline isolation failed'; end if;
end $test$;
set local role service_role;
do $check$
begin
  if not exists (select from public.eddy_previously_hosted where source_row=90002 and role_signal='booking')
    then raise exception 'Server cannot read projection'; end if;
  begin
    perform work_email from eddy_review.historical_contacts limit 1;
    raise exception 'Email disclosure';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.eddy_previously_hosted set review_status='buyer' where source_row=90002;
    raise exception 'Review is writable';
  -- PostgreSQL may reject the join view before checking the column ACL.
  exception when insufficient_privilege or sqlstate '55000' then null;
  end;
end $check$;
rollback;
