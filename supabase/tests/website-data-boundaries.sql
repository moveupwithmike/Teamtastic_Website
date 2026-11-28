-- Website-only access, classification and configured retention contracts.
-- All fixtures, JWT claims and role changes are transaction-local and roll back.
begin;
set local statement_timeout='30s';
create temporary table qa_website_tables(name text primary key);
insert into qa_website_tables values
('advertising_campaign_controls'),('agent_log'),('audience_snapshots'),('campaign_ad_spend'),
('conversion_health_runs'),('daily_growth_agendas'),('daily_reports'),('deals'),('eddie_action_receipts'),
('family_competitor_research_runs'),('family_competitor_sources'),('funnel_events'),('growth_experiments'),
('leads'),('mailbox_sync_state'),('marketing_asset_drafts'),('marketing_performance_snapshots'),
('marketing_recommendations'),('messages'),('organic_opportunities'),('production_incidents'),
('production_record_classifications'),('proposals'),('prospects'),('sales_response_drafts'),
('sales_response_revisions'),('tasks');
grant select on qa_website_tables to anon,authenticated,service_role;
do $$declare t text; r record;begin
 for t in select name from qa_website_tables loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity)then raise exception 'Website table missing RLS: %',t;end if;
 end loop;
 for r in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('check_event_capacity','finalize_proposal_send','finalize_sales_response_send','get_daily_action_queue','get_lead_source_roi','get_live_sales_totals','record_email_send_result','refresh_social_measurement','reserve_email_send','reserve_office_sign_in')loop
  if has_function_privilege('anon',r.oid,'EXECUTE') or has_function_privilege('authenticated',r.oid,'EXECUTE') or not has_function_privilege('service_role',r.oid,'EXECUTE')then raise exception 'Website function permission mismatch: %',r.proname;end if;
 end loop;
 if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('check_event_capacity','finalize_proposal_send','finalize_sales_response_send','get_daily_action_queue','get_lead_source_roi','get_live_sales_totals','record_email_send_result','refresh_social_measurement','reserve_email_send','reserve_office_sign_in'))<>10 then raise exception 'Expected Website functions missing';end if;
 for t in select unnest(array['production_record_classification_status','latest_production_record_classifications']) loop
  if has_table_privilege('anon','public.'||t,'SELECT') or has_table_privilege('authenticated','public.'||t,'SELECT') or not has_table_privilege('service_role','public.'||t,'SELECT') then raise exception 'Classification view permission mismatch: %',t;end if;
 end loop;
 if (select count(*) from storage.buckets where id in('distribution-media','daily-report-audio') and not public)<>2 then raise exception 'Website media buckets must remain private';end if;
 if not exists(select 1 from cron.job where jobname='purge-old-funnel-events' and active and command ilike '%180 days%')then raise exception 'Configured 180-day tracking cleanup missing';end if;
 if exists(select 1 from public.system_config where id=true and(outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled or phase4_email_enabled or social_master_enabled or advertising_master_enabled or proposal_email_enabled))then raise exception 'Email/outbound controls must stay off';end if;
end$$;
set local role service_role;
do $$declare p uuid:=gen_random_uuid();l uuid:=gen_random_uuid();d uuid:=gen_random_uuid();c uuid:=gen_random_uuid();tag text:=gen_random_uuid()::text;begin
 insert into public.prospects(id,full_name,email,source,metadata)values(p,'EDDY QA data boundary','qa-data-'||tag||'@example.invalid','website','{"synthetic_test":true}');
 insert into public.leads(id,submission_id,name,email,email_normalized,lead_source,prospect_id,context)values(l,gen_random_uuid(),'EDDY QA data boundary','qa-data-'||tag||'@example.invalid','qa-data-'||tag||'@example.invalid','website',p,'{"synthetic_test":true}');
 insert into public.deals(id,prospect_id,title,stage,expected_value)values(d,p,'EDDY QA data boundary','qualified',1);
 insert into public.production_record_classifications(id,record_type,record_id,classification,reason,actor)values(c,'prospect',p,'test_qa','Rollback-only Website access test','QA');
 if (select count(*) from public.production_record_classification_status where record_id in(p,l,d) and classification='test_qa')<>3 then raise exception 'QA lineage was not excluded from production';end if;
 begin update public.production_record_classifications set reason='overwritten' where id=c;raise exception 'History update was accepted';exception when raise_exception then if sqlerrm<>'Classification history is append-only' then raise;end if;end;
 begin delete from public.production_record_classifications where id=c;raise exception 'History deletion was accepted';exception when raise_exception then if sqlerrm<>'Classification history is append-only' then raise;end if;end;
end$$;
set local role anon;
do $$declare t text;begin
 for t in select name from qa_website_tables loop
  begin execute format('select 1 from public.%I limit 0',t);raise exception 'Anonymous SELECT unexpectedly allowed: %',t;exception when insufficient_privilege then null;end;
 end loop;
end$$;
set local role authenticated;
-- Simulate an ordinary signed-in caller with an arbitrary self-claimed admin label.
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated','user_metadata',jsonb_build_object('role','admin'))::text,true);
do $$declare t text;hits bigint;begin
 for t in select name from qa_website_tables loop
  begin
   if t in('leads','production_incidents')then execute format('select count(*) from public.%I',t)into hits;if hits<>0 then raise exception 'Ordinary browser caller can read admin records: %',t;end if;
   else execute format('select 1 from public.%I limit 0',t);raise exception 'Ordinary browser SELECT unexpectedly allowed: %',t;end if;
  exception when insufficient_privilege then null;end;
 end loop;
end$$;
rollback;
select 'PASS: 27 Website table boundaries, 10 backend-only functions, immutable QA classification history, test lineage and existing 180-day tracking retention; all fixtures rolled back, no emails or customer deletions' as evidence;
