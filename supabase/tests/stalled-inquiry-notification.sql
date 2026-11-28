-- Requires a pre-existing, synthetic inquiry; all changes are rolled back.
begin;
update public.notification_deliveries set status='sending',updated_at=now()-interval '6 minutes'
where lead_id='a006f7f1-041d-4dac-a11b-5b477db71011' and notification_type='internal_email';
select public.retry_pending_lead_notifications();
select public.retry_pending_lead_notifications();
do $$
begin
  if (select status from public.notification_deliveries where lead_id='a006f7f1-041d-4dac-a11b-5b477db71011' and notification_type='internal_email') is distinct from 'review_required' then
    raise exception 'Stalled delivery not held';
  end if;
  if (select count(*) from public.tasks t join public.notification_deliveries d on t.source='notification_reconciliation:'||d.id where d.lead_id='a006f7f1-041d-4dac-a11b-5b477db71011')<>1 then
    raise exception 'Missing/duplicate reconciliation task';
  end if;
end
$$;
rollback;
