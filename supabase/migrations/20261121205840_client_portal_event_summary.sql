-- Client-owned commercial facts only; no Host controls, access secrets or internal notes.
create or replace function private.client_portal_summary()
returns jsonb language plpgsql security definer set search_path='' as $$
declare contact public.client_contacts%rowtype; requests jsonb; payments jsonb:='[]';
begin
 if auth.uid() is null or not private.has_active_auth_session() then raise exception 'Client authentication required' using errcode='42501';end if;
 select * into strict contact from public.client_contacts where user_id=auth.uid();
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'status',r.status,'preferred_date',r.preferred_date,'preferred_time',r.preferred_time,'participants_count',r.participants_count,'duration_hours',r.duration_hours,'event_id',r.converted_event_id,'timezone',h.event_timezone) order by r.created_at desc),'[]') into requests
 from public.event_requests r left join public.commercial_handoffs h on h.event_request_id=r.id
 where r.client_id=contact.client_id and r.status not in ('converted');
 if contact.portal_role in ('client_admin','organizer') then
 with facts as (
 select d.id,d.event_id,coalesce(p.package_name,e.title,'Your event') title,d.outcome,e.status event_status,
   coalesce(q.currency,p.currency,d.currency,'usd') currency,
   case when q.source in ('office_proposal','client_portal_proposal') or q.payment_kind='full_payment' then q.quoted_total_cents::numeric/100 else p.price end total_amount,
   coalesce(paid.amount,0) amount_paid,greatest(coalesce(d.amount_refunded,0),0) amount_refunded,
   coalesce(paid.currency_count,0)>1 or (paid.currency is not null and lower(paid.currency)<>lower(coalesce(q.currency,p.currency,d.currency,'usd'))) currency_mismatch,
   q.status request_status,p.id proposal_id,p.expires_on,coalesce(q.amount_due_now_cents::numeric/100,round(p.price/2,2)) deposit_amount
 from public.deals d left join public.events e on e.id=d.event_id
 left join lateral(select * from public.proposals where deal_id=d.id and status in ('sent','approved','decision_pending','accepted') order by created_at desc,id limit 1)p on true
 left join lateral(select * from public.payment_requests where deal_id=d.id and status not in ('cancelled','expired') order by (status='paid') desc,created_at desc,id limit 1)q on true
 left join lateral(select sum(amount) amount,count(distinct lower(currency)) currency_count,min(lower(currency)) currency from public.deal_payments where deal_id=d.id)paid on true
 where d.client_id=contact.client_id
 ), labeled as (
 select *,case when currency_mismatch then 'review_required'
   when amount_refunded>0 then case when amount_refunded>=amount_paid then 'refunded' else 'partially_refunded' end
   when outcome='lost' or event_status='cancelled' then 'cancelled'
   when amount_paid>0 and total_amount is not null and amount_paid>=total_amount then 'paid'
   when amount_paid>0 then 'deposit_received'
   when request_status='paid' then 'processing'
   else 'awaiting_payment' end payment_status from facts
 ), deal_rows as (
 select jsonb_build_object('id',id,'deal_id',id,'event_id',event_id,'title',title,'currency',currency,'total_amount',case when currency_mismatch then null else total_amount end,
 'amount_paid',case when currency_mismatch then null else amount_paid end,'amount_refunded',amount_refunded,
 'remaining_amount',case when total_amount is not null and amount_refunded=0 and not currency_mismatch then greatest(total_amount-amount_paid,0) end,
 'status',payment_status,'proposal_id',proposal_id,'can_pay_deposit',payment_status='awaiting_payment' and proposal_id is not null and (expires_on is null or expires_on>=current_date),
 'deposit_amount',case when payment_status='awaiting_payment' then deposit_amount end) value from labeled
 ), direct_rows as (
 select jsonb_build_object('id',c.id,'deal_id',null,'event_id',c.event_id,'title',coalesce(e.title,'Event payment'),'currency',s.currency,
 'total_amount',case when s.payment_kind='full_payment' then s.amount_total::numeric/100 end,
 'amount_paid',s.amount_total::numeric/100,'amount_refunded',coalesce(refunds.amount,0)::numeric/100,
 'remaining_amount',case when s.payment_kind='full_payment' and coalesce(refunds.amount,0)=0 then 0 end,
 'status',case when coalesce(refunds.amount,0)>0 then case when refunds.amount>=s.amount_total then 'refunded' else 'partially_refunded' end when s.payment_kind='full_payment' then 'paid' else 'deposit_received' end,
 'proposal_id',null,'can_pay_deposit',false,'deposit_amount',null) value
 from public.client_conversions c join public.stripe_events s on s.id=c.stripe_event_id left join public.events e on e.id=c.event_id
 left join lateral(select sum(amount_cents) amount from public.refunds where stripe_payment_intent_id=s.stripe_payment_intent_id and status='succeeded')refunds on true
 where c.client_id=contact.client_id and c.deal_id is null and s.payment_status='paid'
 and not exists(select 1 from public.deal_payments dp join public.deals d on d.id=dp.deal_id where dp.stripe_event_id=s.id and d.client_id=contact.client_id)
 ) select coalesce(jsonb_agg(value),'[]') into payments from (select value from deal_rows union all select value from direct_rows) all_payments;
 end if;
 return jsonb_build_object('client_id',contact.client_id,'requests',requests,'payments',payments,'can_view_payments',contact.portal_role in ('client_admin','organizer'));
exception when no_data_found then raise exception 'Client portal access required' using errcode='42501'; when too_many_rows then raise exception 'Client portal account requires review' using errcode='42501';
end $$;
revoke all on function private.client_portal_summary() from public,anon;
grant execute on function private.client_portal_summary() to authenticated;
create or replace function public.get_client_portal_summary()
returns jsonb language sql security invoker set search_path='' as $$select private.client_portal_summary()$$;
revoke all on function public.get_client_portal_summary() from public,anon;
grant execute on function public.get_client_portal_summary() to authenticated;
