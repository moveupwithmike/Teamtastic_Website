begin;
set local qa.expect_hardened=true;
create temporary table payment_outcome_results(test text,passed boolean);
do $tests$
declare token text:=replace(gen_random_uuid()::text,'-',''); request_id uuid:=gen_random_uuid(); result jsonb; snapshot jsonb; receipt uuid; hardened boolean:=current_setting('qa.expect_hardened')::boolean; status_value text;
begin
 -- All receipt flags are livemode=false. No paid conversion or game command is called.
 insert into public.payment_requests(id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
 values(request_id,'eddy_qa','deposit',200,200,'usd','qa','eddy-outcomes-'||token,'checkout_created',now()+interval '1 day','cs_test_eddy_'||token);
 result:=public.reconcile_sandbox_checkout_payment('evt_eddy_pending_'||token,'cs_test_eddy_'||token,request_id,'pi_eddy_'||token,200,'usd','unpaid',null,null,'hosted_event_deposit',now(),false);
 if result->'payment'->>'payment_status'<>'unpaid' or result->>'eligible'<>'false' or (select status from public.payment_requests where id=request_id)<>'checkout_created' then raise exception 'Pending payment incorrectly fulfilled/settled';end if;
 insert into payment_outcome_results values('unpaid completed receipt remains pending and nonfulfillable',true);
 result:=public.reconcile_sandbox_checkout_payment('evt_eddy_failed_'||token,'cs_test_eddy_'||token,request_id,'pi_eddy_'||token,200,'usd','failed',null,null,'hosted_event_deposit',now()+interval '1 second',false);
 if result->'payment'->>'payment_status'<>'failed' then raise exception 'Failure not recorded';end if;
 if ((select status from public.payment_requests where id=request_id)='expired') is distinct from hardened then raise exception 'Failure retry availability unexpected';end if;
 insert into payment_outcome_results values('delayed failure recorded; candidate retires failed request for safe fresh retry',true);
 result:=public.reconcile_sandbox_checkout_payment('evt_eddy_old_pending_'||token,'cs_test_eddy_'||token,request_id,'pi_eddy_'||token,200,'usd','unpaid',null,null,'hosted_event_deposit',now(),false);
 if ((result->'payment'->>'payment_status')='failed') is distinct from hardened then raise exception 'Failure replay boundary unexpected';end if;
 insert into payment_outcome_results values('older unpaid delivery cannot erase delayed failure after fix',true);
 -- A fresh sandbox session can settle once; older failures cannot regress it.
 request_id:=gen_random_uuid();
 insert into public.payment_requests(id,source,payment_kind,quoted_total_cents,amount_due_now_cents,currency,pricing_version,fingerprint,status,expires_at,stripe_checkout_session_id)
 values(request_id,'eddy_qa','deposit',200,200,'usd','qa','eddy-success-'||token,'checkout_created',now()+interval '1 day','cs_test_eddy_success_'||token);
 result:=public.reconcile_sandbox_checkout_payment('evt_eddy_success_pending_'||token,'cs_test_eddy_success_'||token,request_id,'pi_eddy_success_'||token,200,'usd','unpaid',null,null,'hosted_event_deposit',now(),false);
 result:=public.reconcile_sandbox_checkout_payment('evt_eddy_paid_'||token,'cs_test_eddy_success_'||token,request_id,'pi_eddy_success_'||token,200,'usd','paid',null,null,'hosted_event_deposit',now()+interval '1 second',false);
 receipt:=(result->'payment'->>'id')::uuid;
 if result->'payment'->>'payment_status'<>'paid' or result->>'eligible'<>'false' then raise exception 'Sandbox success/mode exclusion incorrect';end if;
 insert into payment_outcome_results values('delayed sandbox success settles request but cannot fulfill a real event',true);
 result:=public.reconcile_sandbox_checkout_payment('evt_eddy_paid_retry_'||token,'cs_test_eddy_success_'||token,request_id,'pi_eddy_success_'||token,200,'usd','failed',null,null,'hosted_event_deposit',now()+interval '2 seconds',false);
 if result->'payment'->>'payment_status'<>'paid' or (select count(*) from public.stripe_events where stripe_session_id='cs_test_eddy_success_'||token)<>1 then raise exception 'Paid payment regressed or duplicated';end if;
 insert into payment_outcome_results values('paid replay stays paid with one receipt',true);
 result:=public.reconcile_sandbox_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','pending',null,null,now(),now(),'evt_refund_pending_'||token,false);
 result:=public.reconcile_sandbox_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','succeeded',null,null,now(),now()+interval '1 second','evt_refund_success_'||token,false);
 if not exists(select 1 from public.refunds where stripe_refund_id='re_eddy_'||token and status='succeeded' and stripe_event_id=receipt) then raise exception 'Partial refund did not reconcile';end if;
 insert into payment_outcome_results values('pending to succeeded partial refund matched to sandbox receipt',true);
 result:=public.reconcile_sandbox_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','failed',null,'insufficient_funds',now(),now()+interval '2 seconds','evt_refund_failed_'||token,false);
 if (exists(select 1 from public.refunds where stripe_refund_id='re_eddy_'||token and status='failed')) is distinct from hardened then raise exception 'Late refund failure boundary unexpected';end if;
 insert into payment_outcome_results values('later refund failure replaces temporary success after fix',true);
 if hardened then
 result:=public.reconcile_sandbox_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','succeeded',null,null,now(),now()+interval '2 seconds','evt_refund_late_success_'||token,false);
 if result->>'applied'<>'false' or not exists(select 1 from public.refunds where stripe_refund_id='re_eddy_'||token and status='failed') then raise exception 'Failed refund revived by reordered success';end if;
 end if;
 insert into payment_outcome_results values('terminal refund failure cannot be revived by same-second success',true);
 result:=public.reconcile_sandbox_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'usd','pending',null,null,now(),now()-interval '1 second','evt_refund_stale_'||token,false);
 if result->>'applied'<>'false' then raise exception 'Stale pending refund regressed state';end if;
 insert into payment_outcome_results values('stale pending refund is ignored',true);
 result:=public.reconcile_sandbox_stripe_refund('re_eddy_'||token,'pi_eddy_success_'||token,'ch_eddy_'||token,50,'eur','succeeded',null,null,now(),now()+interval '3 seconds','evt_refund_wrong_currency_'||token,false);
 if result->>'reconciled'<>'false' then raise exception 'Cross-currency refund applied';end if;
 insert into payment_outcome_results values('refund currency mismatch fails closed',true);
 if exists(select 1 from public.deal_payments where stripe_event_id=receipt) or exists(select 1 from public.client_conversions where stripe_event_id=receipt) then raise exception 'Sandbox payment entered real ledger/handoff';end if;
 insert into payment_outcome_results values('no commercial ledger entry or client conversion from sandbox receipt',true);
end $tests$;


do $guards$ begin
begin perform public.reconcile_sandbox_checkout_payment('evt_mode_guard','cs_test_guard',null,null,100,'usd','paid',null,null,'hosted_event_deposit',now(),true);raise exception 'Live mode was accepted';exception when others then if sqlerrm<>'Sandbox receipts only' then raise;end if;end;
insert into payment_outcome_results values('sandbox checkout rejects live mode before writes',true);
begin perform public.reconcile_sandbox_stripe_refund('re_mode_guard','pi_mode_guard',null,100,'usd','succeeded',null,null,now(),now(),'evt_mode_guard',true);raise exception 'Live mode was accepted';exception when others then if sqlerrm<>'Sandbox refunds only' then raise;end if;end;
insert into payment_outcome_results values('sandbox refund rejects live mode before writes',true);
if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('reconcile_sandbox_checkout_payment','reconcile_sandbox_stripe_refund') and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') or not has_function_privilege('service_role',p.oid,'execute'))) then raise exception 'Sandbox function permission mismatch';end if;
insert into payment_outcome_results values('only service role can execute sandbox functions',true);
if md5(pg_get_functiondef('public.reconcile_checkout_payment(text,text,uuid,text,integer,text,text,uuid,text,text,timestamp with time zone,boolean)'::regprocedure))<>'e404d5a063074a11614141a824164a13' or md5(pg_get_functiondef('public.reconcile_stripe_refund(text,text,text,integer,text,text,text,text,timestamp with time zone,timestamp with time zone,text)'::regprocedure))<>'ebba168ca860e9482adfd57404d9fce4' then raise exception 'Production function changed';end if;
insert into payment_outcome_results values('both original production payment functions unchanged',true);
end $guards$;
select * from payment_outcome_results order by test;

rollback;