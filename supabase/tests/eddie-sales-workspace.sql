-- Run against a migrated database. All fixtures and effects roll back.
begin;
set local role service_role;
do $$
declare c uuid:=gen_random_uuid(); co uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); d uuid; lead_id uuid:=gen_random_uuid(); payment_id uuid:=gen_random_uuid(); result jsonb; blocked boolean; settings jsonb;
begin
  insert into public.companies(id,name,domain) values(co,'Workspace QA','workspace-qa.example.invalid');
  insert into public.eddie_campaigns(id,name,offer,landing_path,assets,created_by,approved_by,approved_at)
    values(c,'Workspace QA','A hosted team game show for QA','/virtual-team-building','{}','qa-owner','qa-owner',now());
  insert into public.prospects(id,company_id,first_name,email,status,metadata)
    values(p,co,'QA','workspace-qa@example.invalid','researching',jsonb_build_object('campaign_id',c,'email_status','verified'));
  settings:=jsonb_build_object('name','Reviewed QA campaign','goal','Qualified conversations','candidate_limit',10,'enrichment_limit',0,
    'targeting',jsonb_build_object('titles',jsonb_build_array('HR director'),'seniorities',jsonb_build_array('director'),'locations',jsonb_build_array('United States'),'employee_min',25,'employee_max',250));
  result:=public.save_eddie_campaign_settings(c,1,settings,'qa-owner');
  if result->>'saved'<>'true' then raise exception 'Settings were not saved'; end if;
  blocked:=false;
  begin perform public.save_eddie_campaign_settings(c,1,settings,'qa-owner'); exception when others then blocked:=true; end;
  if not blocked then raise exception 'Stale settings overwrite was accepted'; end if;
  perform public.record_eddie_event_signal(s,co,'direct_intent','holiday','https://example.invalid/events','The company explicitly requested a hosted holiday game show.',now()-interval '1 day',now()+interval '7 days','qa-owner');
  if not public.eddie_reviewed_signal(s,co) then raise exception 'Reviewed evidence missing'; end if;
  if public.eddie_reviewed_signal(s,gen_random_uuid()) then raise exception 'Wrong company accepted'; end if;
  update public.signals set intent_kind='seasonal' where id=s;
  if public.eddie_reviewed_signal(s,co) then raise exception 'Seasonal timing became buying evidence'; end if;
  update public.signals set intent_kind='direct_intent' where id=s;
  result:=public.save_eddie_personalized_draft(c,p,2,'A team event idea','Would a hosted virtual game show suit your team?',s,'workspace-qa:'||c,'qa-owner');
  d:=(result->>'draft_id')::uuid;
  if d is null or (select status from public.outreach_drafts where id=d)<>'review' then raise exception 'Draft did not enter review'; end if;
  if exists(select 1 from public.leads where prospect_id=p) then raise exception 'Draft created a lead'; end if;
  update public.signals set expires_at=now()-interval '1 minute' where id=s;
  blocked:=false;
  begin update public.outreach_drafts set status='approved',approved_by='qa-owner',approved_at=now() where id=d; exception when others then if SQLERRM not like 'Campaign settings or reviewed evidence changed%' then raise exception 'Unexpected approval failure: %',SQLERRM; end if; blocked:=true; end;
  if not blocked then raise exception 'Expired evidence draft could be approved'; end if;
  insert into public.eddie_campaign_costs(id,campaign_id,category,amount_cents,incurred_on,reference,recorded_by) values(r,c,'ai',125,current_date,'QA invoice','qa-owner');
  insert into public.eddie_campaign_costs(id,campaign_id,category,amount_cents,incurred_on,reference,recorded_by) values(gen_random_uuid(),c,'ai',125,current_date,'QA invoice','qa-owner') on conflict(campaign_id,category,incurred_on,reference) do nothing;
  result:=public.get_eddie_sales_workspace(c);
  if (result->'campaigns'->0->>'recorded_cost_cents')::integer<>125 then raise exception 'Duplicate cost was counted'; end if;
  if (result->'campaigns'->0->>'inquiries')::integer<>0 then raise exception 'Research counted as inquiry'; end if;
  if (result->'campaigns'->0->>'paid_bookings')::integer<>0 then raise exception 'Research counted as booking'; end if;
  if (result->'campaigns'->0->>'contacts')::integer<>1 then raise exception 'Contact missing from pipeline'; end if;
  -- A matched live receipt contributes net collected cash exactly once per inquiry.
  insert into public.leads(id,submission_id,prospect_id,name,email,email_normalized,lead_source,utm_campaign,context)
    values(lead_id,gen_random_uuid(),p,'Reporting QA','workspace-qa@example.invalid','workspace-qa@example.invalid','event_quiz','eddie_'||c::text,'{}');
  insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence)
    values('lead',lead_id,'production','Rollback-only reporting verification','qa-owner','{}');
  insert into public.stripe_events(id,stripe_event_id,stripe_session_id,lead_id,amount_total,currency,payment_status,product_key,matched,livemode,paid_at)
    values(payment_id,'evt_workspace_'||c,'cs_live_workspace_'||c,lead_id,10000,'usd','paid','hosted_event_deposit',true,true,now());
  insert into public.refunds(stripe_refund_id,stripe_event_id,amount_cents,currency,status,stripe_created_at,last_stripe_event_id,last_stripe_event_created_at)
    values('re_workspace_partial_'||c,payment_id,2500,'usd','succeeded',now(),'evt_refund_partial_'||c,now());
  result:=public.get_eddie_sales_workspace(c);
  if (result->'campaigns'->0->>'net_revenue_cents')::integer<>7500 or (result->'campaigns'->0->>'paid_bookings')::integer<>1 then raise exception 'Partial refund reporting is wrong: %',result->'campaigns'; end if;
  insert into public.refunds(stripe_refund_id,stripe_event_id,amount_cents,currency,status,stripe_created_at,last_stripe_event_id,last_stripe_event_created_at)
    values('re_workspace_remaining_'||c,payment_id,7500,'usd','succeeded',now(),'evt_refund_remaining_'||c,now());
  result:=public.get_eddie_sales_workspace(c);
  if (result->'campaigns'->0->>'net_revenue_cents')::integer<>0 or (result->'campaigns'->0->>'paid_bookings')::integer<>0 then raise exception 'Fully refunded payment still counted'; end if;
  if has_table_privilege('anon','public.eddie_campaign_costs','select') or has_function_privilege('authenticated','public.get_eddie_sales_workspace(uuid)','execute') then raise exception 'Browser role can access sales workspace'; end if;
  insert into public.eddie_action_receipts(id,actor_email,action_type) values(gen_random_uuid(),'qa@example.invalid','configure_sales_campaign');
end $$;
rollback;
