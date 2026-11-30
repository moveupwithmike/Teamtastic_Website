-- Executed after fresh explicit owner approval; only this release's disposable QA replay fixture. Independent zero-row readback is recorded alongside this file.
begin;
do $guard$ begin
if not exists(select 1 from public.leads where id='742ee38b-d6ed-4b32-9282-0306ae5fabe0' and prospect_id='c0af7fbc-5a72-449f-bc48-64b4812673c5' and context->>'qa_run'='eddy-payment-release-20261130' and context->>'synthetic_test'='true') then raise exception 'Not current QA fixture';end if;
if exists(select 1 from public.stripe_events where id='4b0d8a4d-2379-43ca-847b-982bc1e81d72' and (livemode is distinct from false or lead_id<>'742ee38b-d6ed-4b32-9282-0306ae5fabe0')) then raise exception 'Not QA sandbox receipt';end if;
if exists(select 1 from public.deal_payments where stripe_event_id='4b0d8a4d-2379-43ca-847b-982bc1e81d72') or exists(select 1 from public.client_conversions where lead_id='742ee38b-d6ed-4b32-9282-0306ae5fabe0') or exists(select 1 from public.bookings where prospect_id='c0af7fbc-5a72-449f-bc48-64b4812673c5') or exists(select 1 from public.deals where prospect_id='c0af7fbc-5a72-449f-bc48-64b4812673c5') or exists(select 1 from public.clients where primary_prospect_id='c0af7fbc-5a72-449f-bc48-64b4812673c5') then raise exception 'Unexpected commercial linkage';end if;
if exists(select 1 from public.notification_deliveries where lead_id='742ee38b-d6ed-4b32-9282-0306ae5fabe0' and (attempts<>0 or provider_message_id is not null)) then raise exception 'Unexpected sending';end if;
if (select count(*) from public.refunds where id in ('e36b37ea-8874-4c8c-ac7e-5780e72d44dc','1694ff1d-9f40-489b-bd2b-fe198437f4ad','46ecb84f-c409-4cf1-a26c-48629fc5f0e6') and created_at>=(select created_at from public.leads where id='742ee38b-d6ed-4b32-9282-0306ae5fabe0'))<>3 then raise exception 'Not newly created QA refunds';end if;
end $guard$;
delete from public.tasks where id in ('52c52035-2bef-4813-8c01-e6be2141e1d7','fbaf1d0f-32c7-459d-839d-491882d6f593');
delete from public.refunds where id in ('e36b37ea-8874-4c8c-ac7e-5780e72d44dc','1694ff1d-9f40-489b-bd2b-fe198437f4ad','46ecb84f-c409-4cf1-a26c-48629fc5f0e6');
delete from public.stripe_events where id='4b0d8a4d-2379-43ca-847b-982bc1e81d72';
delete from public.payment_requests where id='354b9ca1-7463-43a7-a3fa-d96a17125401';
delete from public.leads where id='742ee38b-d6ed-4b32-9282-0306ae5fabe0';
delete from public.prospects where id='c0af7fbc-5a72-449f-bc48-64b4812673c5';
select 'Disposable sandbox replay fixture removed' result;
commit;
