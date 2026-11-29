BEGIN;
DO $cleanup$
DECLARE n integer;
BEGIN
 ASSERT EXISTS(select 1 from public.leads where id='50f53007-f464-438e-a78e-d23813ee6e81' and submission_id='93878e3c-d912-480d-907f-4a9bb05429a0' and name='EDDY QA — Native date verification 1129' and email='accendollc+eddy-intake-1121@gmail.com' and prospect_id='1e5f7809-a643-4375-8d05-7219822ed6cc'),'QA enquiry identity changed';
 ASSERT (select count(*) from public.notification_deliveries where lead_id='50f53007-f464-438e-a78e-d23813ee6e81' and status='test_suppressed' and attempts=0 and provider_message_id is null)=2,'Notification state changed';
 ASSERT NOT EXISTS(select 1 from public.bookings where lead_id='50f53007-f464-438e-a78e-d23813ee6e81'),'Booking exists';
 ASSERT NOT EXISTS(select 1 from public.payment_requests where lead_id='50f53007-f464-438e-a78e-d23813ee6e81'),'Payment request exists';
 ASSERT NOT EXISTS(select 1 from public.client_conversions where lead_id='50f53007-f464-438e-a78e-d23813ee6e81'),'Client conversion exists';
 ASSERT NOT EXISTS(select 1 from public.sales_response_drafts where lead_id='50f53007-f464-438e-a78e-d23813ee6e81'),'Response draft exists';
 ASSERT EXISTS(select 1 from public.production_record_classification_status where record_type='prospect' and record_id='1e5f7809-a643-4375-8d05-7219822ed6cc' and classification='test_qa'),'Owned QA classification changed';
 UPDATE public.prospects SET full_name='EDDY QA owned inbox',phone=null,last_inbound_at='2026-11-22 22:58:02.402398+00',audience_type='corporate'
 WHERE id='1e5f7809-a643-4375-8d05-7219822ed6cc' and full_name='EDDY QA — Native date verification 1129' and last_inbound_at='2026-11-29 23:49:50.073788+00';
 GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=1,'Prospect changed after test; restore aborted';
 DELETE FROM public.tasks WHERE id='6de2e4a0-f6df-4d4c-934d-7dea44490a2a' and source='inbound_lead:50f53007-f464-438e-a78e-d23813ee6e81' and fingerprint='inbound-lead-review:50f53007-f464-438e-a78e-d23813ee6e81';
 GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=1,'QA task changed';
 DELETE FROM public.leads WHERE id='50f53007-f464-438e-a78e-d23813ee6e81' and submission_id='93878e3c-d912-480d-907f-4a9bb05429a0';
 GET DIAGNOSTICS n=ROW_COUNT; ASSERT n=1,'QA lead changed';
END $cleanup$;
COMMIT;
SELECT NOT EXISTS(select 1 from public.leads where id='50f53007-f464-438e-a78e-d23813ee6e81') as qa_lead_removed,
NOT EXISTS(select 1 from public.tasks where source='inbound_lead:50f53007-f464-438e-a78e-d23813ee6e81') as qa_task_removed,
NOT EXISTS(select 1 from public.notification_deliveries where lead_id='50f53007-f464-438e-a78e-d23813ee6e81') as suppressed_qa_outbox_removed,
EXISTS(select 1 from public.leads where id='63b8e6fc-24d2-4258-aa36-aac0b159bb02') as previous_qa_lead_preserved,
EXISTS(select 1 from public.prospects where id='1e5f7809-a643-4375-8d05-7219822ed6cc' and full_name='EDDY QA owned inbox' and phone is null and last_inbound_at='2026-11-22 22:58:02.402398+00' and audience_type='corporate') as previous_qa_prospect_details_restored,
(select md5(to_jsonb(c)::text) from public.system_config c)='4617c509402c783d6e8874929f128cfb' as controls_unchanged;
