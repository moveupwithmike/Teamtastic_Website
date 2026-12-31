-- Use in an isolated transaction with UTC timestamps. For a read-only SQL editor,
-- select only the WITH query below, through ORDER BY. No source rows change.
create temporary view eligible_eddy_tasks as
-- Run in a read-only transaction for a preview. This query returns no names,
-- addresses or message content. Review each ID and keep the manifest private.
with status as materialized (
 select record_type,record_id,classification from public.production_record_classification_status
 where record_type in ('task','prospect','booking','lead','deal')
), batch as (
 select t.*,c.classification as cohort from public.tasks t
 join status c on c.record_type='task' and c.record_id=t.id
 join status p on p.record_type='prospect' and p.record_id=t.prospect_id and p.classification=c.classification
 join public.prospects person on person.id=t.prospect_id
 where t.status='open' and t.due_at<now() and t.assigned_to='michael'
   and t.client_id is null and t.event_id is null
   and not exists (
     select from (
       select 'lead' kind,id from public.leads where prospect_id=t.prospect_id
       union all select 'booking',id from public.bookings where prospect_id=t.prospect_id
       union all select 'deal',id from public.deals where prospect_id=t.prospect_id
     ) related left join status s on s.record_type=related.kind and s.record_id=related.id
     where s.classification is distinct from c.classification
   )
   and ((c.classification='previous_inquiry' and person.status='previous_inquiry'
      and exists(select from public.deals d where d.prospect_id=t.prospect_id and d.outcome='previous_inquiry'
         and d.stage='previous_inquiry' and d.metadata#>>'{inquiry_review,outreach_approved}'='false')
      and not exists(select from public.deals d where d.prospect_id=t.prospect_id and d.outcome is distinct from 'previous_inquiry'))
     or (c.classification='test_qa' and t.source like 'inbound_lead:%'))
), links as (
 select b.id from batch b join public.leads l on b.prospect_id=l.prospect_id
 join status s on s.record_type='lead' and s.record_id=l.id and s.classification=b.cohort
 where (b.cohort='test_qa' or l.status='previous_inquiry') and (
   (b.source='inbound_lead:'||l.id and b.fingerprint='inbound-lead-review:'||l.id)
   or (b.source='holiday_sla' and b.fingerprint in ('holiday:speed-to-lead:'||l.id,'holiday:december-risk:'||l.id,
      'holiday:followup:1:'||l.id,'holiday:followup:3:'||l.id,'holiday:followup:7:'||l.id))
   or (b.source='holiday_sla_escalation' and b.fingerprint in ('holiday:escalation:15:'||l.id,
      'holiday:escalation:30:'||l.id,'holiday:escalation:december:'||l.id)))
 union
 select b.id from batch b join public.bookings a on a.prospect_id=b.prospect_id
 join status s on s.record_type='booking' and s.record_id=a.id and s.classification=b.cohort
 where a.ends_at<now() and a.status='confirmed'
 and ((b.source='office_post_call' and b.fingerprint='office:post-call:'||a.id)
   or (b.source='native_booking' and b.fingerprint='booking:prep:'||a.id))
 union
 select b.id from batch b join public.messages m on m.prospect_id=b.prospect_id
 where b.source='inbound_reply' and b.fingerprint='inbound-reply-review:'||m.id and m.direction='inbound'
   and m.classification not in ('unsubscribe','not_interested','complaint','legal')
   and exists(select from public.deals d where d.prospect_id=b.prospect_id and d.outcome='previous_inquiry'
     and m.created_at<=(d.metadata#>>'{inquiry_review,reviewed_at}')::timestamptz)
), eligible as (
 select id from links
 union
 select b.id from batch b join batch parent on b.fingerprint='holiday:escalation:followup:'||parent.id
   and parent.prospect_id=b.prospect_id and b.cohort=parent.cohort
 join links on parent.id=links.id
 where b.source='holiday_sla_escalation' and parent.source='holiday_sla' and parent.fingerprint like 'holiday:followup:%'
)
select t.id,b.cohort,split_part(t.source,':',1) as source,t.status,t.created_at,t.due_at,t.updated_at,
  md5(to_jsonb(t)::text) as revision
from eligible join batch b using(id) join public.tasks t using(id)
order by b.cohort,t.source,t.id;
select * from pg_temp.eligible_eddy_tasks;
