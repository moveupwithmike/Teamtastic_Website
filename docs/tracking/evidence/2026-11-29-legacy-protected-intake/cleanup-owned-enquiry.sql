BEGIN;
DO $cleanup$
DECLARE n integer;
BEGIN
 ASSERT EXISTS(select 1 from public.leads where id='ace37913-017c-439f-9b27-561fd95d89d9' and submission_id='f676ffdf-0238-488d-8100-dc0e0b724b1c' and name='EDDY QA — Protected intake 1129' and email='accendollc+eddy-intake-1121@gmail.com' and prospect_id='1e5f7809-a643-4375-8d05-7219822ed6cc'),'QA enquiry identity changed';
 ASSERT (select count(*) from public.notification_deliveries where lead_id='ace37913-017c-439f-9b27-561fd95d89d9' and status='test_suppressed' and attempts=0 and provider_message_id is null)=2,'Notification state changed';
 ASSERT NOT EXISTS(select 1 from public.bookings where lead_id='ace37913-017c-439f-9b27-561fd95d89d9'),'Booking exists';
 ASSERT NOT EXISTS(select 1 from public.payment_requests where lead_id='ace37913-017c-439f-9b27-561fd95d89d9'),'Payment request exists';
 ASSERT NOT EXISTS(select 1 from public.client_conversions where lead_id='ace37913-017c-439f-9b27-561fd95d89d9'),'Client conversion exists';
 ASSERT NOT EXISTS(select 1 from public.sales_response_drafts where lead_id='ace37913-017c-439f-9b27-561fd95d89d9'),'Response draft exists';
 ASSERT EXISTS(select 1 from public.production_record_classification_status where record_type='prospect' and record_id='1e5f7809-a643-4375-8d05-7219822ed6cc' and classification='test_qa'),'Owned QA classification changed';
 UPDATE public.prospects SET full_name='EDDY QA owned inbox',phone=null,last_inbound_at='2026-11-22 22:58:02.402398+00',audience_type='corporate'
 WHERE id='1e5f7809-a643-4375-8d05-7219822ed6cc' and full_name='EDDY QA — Protected intake 1129' and last_inbound_at='2026-11-29 22:44:44.282706+00';
 GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=1,'Prospect changed after test; restore aborted';
 DELETE FROM public.tasks WHERE id='511bf8be-a2a2-4aa3-95a5-61ebb045b405' and source='inbound_lead:ace37913-017c-439f-9b27-561fd95d89d9' and fingerprint='inbound-lead-review:ace37913-017c-439f-9b27-561fd95d89d9';
 GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=1,'QA task changed';
 DELETE FROM public.leads WHERE id='ace37913-017c-439f-9b27-561fd95d89d9' and submission_id='f676ffdf-0238-488d-8100-dc0e0b724b1c';
 GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=1,'QA lead changed';
END $cleanup$;
COMMIT;
SELECT NOT EXISTS(select 1 from public.leads where id='ace37913-017c-439f-9b27-561fd95d89d9') as qa_lead_removed,
NOT EXISTS(select 1 from public.tasks where source='inbound_lead:ace37913-017c-439f-9b27-561fd95d89d9') as qa_task_removed,
NOT EXISTS(select 1 from public.notification_deliveries where lead_id='ace37913-017c-439f-9b27-561fd95d89d9') as suppressed_qa_outbox_removed,
EXISTS(select 1 from public.leads where id='63b8e6fc-24d2-4258-aa36-aac0b159bb02') as previous_qa_lead_preserved,
EXISTS(select 1 from public.prospects where id='1e5f7809-a643-4375-8d05-7219822ed6cc' and full_name='EDDY QA owned inbox' and phone is null and last_inbound_at='2026-11-22 22:58:02.402398+00' and audience_type='corporate') as previous_qa_prospect_details_restored,
(select md5(to_jsonb(c)::text) from public.system_config c)='4617c509402c783d6e8874929f128cfb' as controls_unchanged;
