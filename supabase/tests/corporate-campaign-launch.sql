-- Provider calls are queued only in this uncommitted transaction and rolled back.
begin;
set local role service_role;
do $$
declare c uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); company uuid:=gen_random_uuid();
  run uuid:=gen_random_uuid(); result jsonb; n integer; token text:=gen_random_uuid()::text;
begin
  insert into public.eddie_campaigns(id,name,offer,landing_path,assets,created_by)
  values(c,'QA campaign','Hosted corporate game show for a team','/virtual-team-building','{}','qa');
  begin
    perform public.set_campaign_research(c,true,'qa-owner');
    raise exception 'Unapproved campaign started';
  exception when raise_exception then
    if sqlerrm<>'Review and approve the campaign first' then raise; end if;
  end;
  update public.eddie_campaigns set approved_at=now(),approved_by='qa' where id=c;
  insert into public.agent_log(agent_name,action,outcome,decision) values('sales-provider-check','check_connections','completed','{"apollo":true,"resend":true}');
  update public.system_config set master_enabled=true,prospecting_enabled=false,outbound_mode='off',prospecting_postal_address='QA mailing address, Example City, USA' where id=true;
  result:=public.set_campaign_research(c,true,'qa-owner');
  if not (result->>'research_enabled')::boolean then raise exception 'Research did not start'; end if;
  if (select prospecting_enabled or outbound_mode<>'off' from public.system_config where id=true) then raise exception 'Research enabled sending'; end if;
  insert into public.apollo_candidates(apollo_person_id,company_name,discovery_query)
  select 'qa-campaign-'||token||'-'||i,'QA company',jsonb_build_object('campaign_id',c) from generate_series(1,8)i;
  n:=automation.queue_selected_apollo_candidates();
  if n<>5 then raise exception 'Expected five queued enrichments, got %',n; end if;
  if automation.queue_selected_apollo_candidates()<>0 then raise exception 'Queue exceeded daily cap'; end if;
  result:=public.claim_campaign_enrichments(run);
  if jsonb_array_length(result)<>5 then raise exception 'Expected five atomic claims'; end if;
  if jsonb_array_length(public.claim_campaign_enrichments(gen_random_uuid()))<>0 then raise exception 'Concurrent claim could repeat provider calls'; end if;
  insert into public.companies(id,name,domain,employee_count,source) values(company,'QA company','qa-'||token||'.invalid',100,'apollo');
  insert into public.prospects(id,company_id,full_name,email,source,status,metadata)
  values(p,company,'QA prospect','qa@qa-'||token||'.invalid','apollo','researching',jsonb_build_object('campaign_id',c,'email_status','verified'));
  insert into public.outreach_drafts(id,prospect_id,campaign_id,subject,body_text,status,fingerprint)
  values(d,p,c,'QA subject','QA copy','review','qa:'||token);
  result:=public.review_campaign_outreach(d,'approve','Reviewed subject',E'Reviewed copy\nTeamtastic\nQA mailing address, Example City, USA\nReply no thanks to stop.','Checked fit and verified business email','qa-owner');
  if not (result->>'reviewed')::boolean then raise exception 'Draft review failed'; end if;
  if exists(select 1 from public.leads where prospect_id=p) then raise exception 'Research manufactured a lead'; end if;
  if (select classification from public.production_record_classification_status where record_type='prospect' and record_id=p)<>'production' then raise exception 'Approved prospect did not get recorded review evidence'; end if;
  if jsonb_array_length(public.claim_campaign_outreach())<>0 then raise exception 'Off switch allowed a send'; end if;
  result:=public.transition_b2b_launch('enable_outbound','qa',null,500);
  if (result->>'changed')::boolean then raise exception 'Missing certification allowed outbound'; end if;
  update public.prospects set status='not_interested' where id=p;
  update public.system_config set prospecting_enabled=true where id=true;
  result:=public.reserve_email_send('prospecting','qa@qa-'||token||'.invalid');
  if result->>'reason'<>'customer_or_booking_stop' then raise exception 'Stopped prospect could receive outreach: %',result; end if;
  update public.prospects set status='qualified' where id=p;
  -- Simulated certificate only inside this rolled-back transaction: verify
  -- that two workers cannot claim the same owner-approved message.
  insert into public.final_production_certifications(started_by,status) values('QA transactional fixture','passed');
  update public.system_config set prospecting_enabled=true,outbound_mode='review' where id=true;
  if jsonb_array_length(public.claim_campaign_outreach())<>1 then raise exception 'Approved message could not be claimed'; end if;
  if jsonb_array_length(public.claim_campaign_outreach())<>0 then raise exception 'Message could be sent twice'; end if;
  insert into public.apollo_candidates(apollo_person_id,company_name,discovery_query)
  select 'qa-campaign-extra-'||token||'-'||i,'QA company',jsonb_build_object('campaign_id',c) from generate_series(1,35)i;
  if (select count(*) from public.apollo_candidates where discovery_query->>'campaign_id'=c::text)<>30 then raise exception 'Campaign candidate cap exceeded'; end if;
  perform public.set_campaign_research(c,false,'qa-owner');
  if jsonb_array_length(public.claim_campaign_enrichments(run))<>0 then raise exception 'Pause allowed enrichment'; end if;
  if (select prospecting_enabled or sequence_followups_enabled from public.system_config where id=true) then raise exception 'Pause did not stop outbound'; end if;
  if has_function_privilege('anon','public.set_campaign_research(uuid,boolean,text)','execute')
    or has_function_privilege('authenticated','public.claim_campaign_outreach()','execute') then raise exception 'Browser role can change campaign authority'; end if;
end
$$;
rollback;
