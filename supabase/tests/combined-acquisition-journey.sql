-- Deployed-worker fixture bytes replayed through real Website backend functions.
-- Never enable system_config. Every provider result is synthetic; all records roll back.
begin;
set local statement_timeout='30s';
create temp table qa_journey_input(payload jsonb);
insert into qa_journey_input values($qa_payload${
  "fixtureTag": "90649b92",
  "fixtureDomain": "qa-combined-90649b92.invalid",
  "fixturePerson": "qa-combined-90649b92",
  "discovery": [
    {
      "apollo_person_id": "qa-combined-90649b92",
      "apollo_organization_id": null,
      "first_name": "Jordan",
      "last_name": null,
      "full_name": "Jordan QA",
      "job_title": "People operations manager",
      "linkedin_url": null,
      "location": null,
      "company_name": "QA Combined Company",
      "company_domain": "qa-combined-90649b92.invalid",
      "company_employee_count": 100,
      "discovery_query": {
        "campaign_id": "d3a8da5e-73b3-4d8c-bbac-b8f21f41ca59",
        "protected_search_id": null,
        "audience_name": "Default People and workplace leaders",
        "business_purpose": "Existing scheduled B2B discovery configuration",
        "titles": [
          "People operations"
        ],
        "industry_keywords": [],
        "seniorities": [
          "manager"
        ],
        "organization_locations": [
          "United States"
        ],
        "employee_range": "25,250"
      },
      "provider_summary": {
        "has_email": false,
        "email_status": null,
        "photo_url_present": false
      }
    }
  ],
  "enrichment": [
    {
      "id": "qa-combined-90649b92",
      "email": "jordan@qa-combined-90649b92.invalid",
      "email_status": "verified",
      "first_name": "Jordan",
      "name": "Jordan QA",
      "title": "People operations manager",
      "organization": {
        "primary_domain": "qa-combined-90649b92.invalid",
        "name": "QA Combined Company",
        "industry": "software",
        "estimated_num_employees": "100"
      }
    }
  ],
  "signal": {
    "id": "98de72de-fa01-4b2e-8ef1-69a8f09ffac9",
    "created_at": "2026-11-23T15:00:00.000Z",
    "updated_at": "2026-11-23T15:00:00.000Z",
    "company_id": "85eafc4d-ceb1-48d3-b881-1ab017011bb6",
    "signal_type": "office_expansion",
    "source_url": "https://news.example.invalid/qa",
    "observed_at": "2026-11-23T15:00:00.000Z",
    "expires_at": "2026-12-23T15:00:00.000Z",
    "strength": 0.8,
    "evidence": "QA Combined Company opens new office",
    "raw_data": {
      "provider": "gdelt",
      "language": "English",
      "query_company": "QA Combined Company"
    },
    "fingerprint": "70d7fc8a387a4ad49cff27780e0f64ed53706e2398d16d28dd384ae75cff7276"
  },
  "initial_draft": {
    "id": "b15d046d-be43-4efd-943e-58c9e85f02cc",
    "created_at": "2026-11-23T15:00:00.000Z",
    "updated_at": "2026-11-23T15:00:00.000Z",
    "prospect_id": "5645ceae-4cb3-4d62-b1aa-d698809345cc",
    "campaign_id": "d3a8da5e-73b3-4d8c-bbac-b8f21f41ca59",
    "signal_id": "98de72de-fa01-4b2e-8ef1-69a8f09ffac9",
    "source_run_id": "1f484a37-6545-421c-bf05-1368987b4b29",
    "subject": "A hosted game-show idea for QA Combined Company",
    "body_text": "Hi Jordan,\n\nI'm reaching out to people who organize team events at companies like QA Combined Company.\n\nI host Teamtastic: live corporate game shows where colleagues can play together from their browsers while I handle the hosting and pacing.\n\nIf you're planning a team social or kickoff, would you like a short demo and a couple of format ideas for your group? We would confirm the date and scope together before booking.\n\nMichael\nTeamtastic\n123 QA Street, Test City\nA promotional message from Teamtastic.\nIf this isn't relevant, reply no thanks and I won't follow up.",
    "personalization_evidence": [
      {
        "signal_type": "office_expansion",
        "evidence": "QA Combined Company opens new office",
        "observed_at": "2026-11-23T15:00:00.000Z"
      }
    ],
    "status": "review",
    "approved_at": null,
    "approved_by": null,
    "model": "deterministic-template",
    "prompt_version": "corporate-campaign-v1",
    "fingerprint": "48636e447cd0b8734df5411521b5979dd2b7250fe25b156cffb6b5e4a2547f9c"
  },
  "suppression_read_probe": {
    "status": 500,
    "data": "Phase 3 pipeline failed"
  },
  "completion_write_probe": {
    "status": 500,
    "data": "Phase 3 pipeline failed"
  },
  "followup_draft": {
    "id": "d7e7bb48-8609-47d0-9910-67caa3efdfdf",
    "created_at": "2026-11-23T15:11:00.000Z",
    "updated_at": "2026-11-23T15:11:00.000Z",
    "campaign_id": "d3a8da5e-73b3-4d8c-bbac-b8f21f41ca59",
    "prospect_id": "5645ceae-4cb3-4d62-b1aa-d698809345cc",
    "sequence_enrollment_id": "00b58692-8ed2-48e6-b2f8-d0403f292fe7",
    "sequence_step": 2,
    "subject": "Follow-up for Jordan",
    "body_text": "QA follow-up for QA Combined Company\n\nMichael\nTeamtastic\n123 QA Street, Test City\nA promotional message from Teamtastic.\nIf this isn't relevant, reply no thanks and I won't follow up.",
    "personalization_evidence": [
      {
        "signal_type": "sequence_followup",
        "evidence": "Scheduled follow-up from sequence step 8cd2acf7-cc64-44eb-b670-c9f9ddbdd7c1."
      }
    ],
    "status": "review",
    "model": "deterministic-template",
    "prompt_version": "sequence-followups-v2-data-driven",
    "fingerprint": "17db3291917e432b666bbdf61e2f653df033c2d2ae0ee835346d14589fb2e4a4"
  },
  "reply": {
    "id": "3650b637-f436-407c-b35e-f5ab20ec6f01",
    "created_at": "2026-11-23T15:11:00.000Z",
    "updated_at": "2026-11-23T15:11:00.000Z",
    "prospect_id": "5645ceae-4cb3-4d62-b1aa-d698809345cc",
    "direction": "inbound",
    "message_type": "inbound_reply",
    "provider": "gmail",
    "provider_message_id": "qa-pricing",
    "provider_thread_id": "qa-thread",
    "header_message_id": null,
    "in_reply_to": null,
    "reference_headers": [],
    "from_address": "jordan@qa-combined-90649b92.invalid",
    "to_addresses": [
      "qa@example.invalid"
    ],
    "cc_addresses": [],
    "subject": "Re: Teamtastic",
    "body_text": "Can you send pricing?",
    "snippet": "Can you send pricing?",
    "raw_headers": {
      "from": "Jordan <jordan@qa-combined-90649b92.invalid>",
      "to": "qa@example.invalid",
      "cc": null,
      "date": null,
      "auto_submitted": null,
      "precedence": null
    },
    "status": "received",
    "classification": "pricing_request",
    "classification_confidence": 0.82,
    "classification_method": "regex",
    "decision_reason": "pricing request language",
    "received_at": "2026-11-23T15:11:00.000Z"
  },
  "optout": {
    "id": "9de3b4c4-ff47-42d3-9007-3d50fbf1b7f6",
    "created_at": "2026-11-23T15:11:00.000Z",
    "updated_at": "2026-11-23T15:11:00.000Z",
    "prospect_id": "5645ceae-4cb3-4d62-b1aa-d698809345cc",
    "direction": "inbound",
    "message_type": "inbound_reply",
    "provider": "gmail",
    "provider_message_id": "qa-optout",
    "provider_thread_id": "qa-thread",
    "header_message_id": null,
    "in_reply_to": null,
    "reference_headers": [],
    "from_address": "jordan@qa-combined-90649b92.invalid",
    "to_addresses": [
      "qa@example.invalid"
    ],
    "cc_addresses": [],
    "subject": "Re: Teamtastic",
    "body_text": "Please unsubscribe me.",
    "snippet": "Please unsubscribe me.",
    "raw_headers": {
      "from": "Jordan <jordan@qa-combined-90649b92.invalid>",
      "to": "qa@example.invalid",
      "cc": null,
      "date": null,
      "auto_submitted": null,
      "precedence": null
    },
    "status": "received",
    "classification": "unsubscribe",
    "classification_confidence": 0.99,
    "classification_method": "regex",
    "decision_reason": "explicit opt-out language",
    "received_at": "2026-11-23T15:11:00.000Z"
  },
  "organic": {
    "opportunity": {
      "id": "1adadd2c-f8c9-48eb-806e-46665dcc0ddb",
      "created_at": "2026-11-23T15:11:00.000Z",
      "updated_at": "2026-11-23T15:11:00.000Z",
      "source_id": "b2556a30-46d5-4344-a070-01cf4105f3d6",
      "external_id": "qa-organic-90649b92",
      "source_url": "https://www.reddit.com/r/qa/comments/90649b92",
      "title": "Planning virtual corporate holiday team building for 100 employees; need vendor budget ideas for November",
      "excerpt": "Remote company event",
      "author_display_name": null,
      "community": null,
      "published_at": "2026-11-23T15:11:00.000Z",
      "persona": "corporate",
      "intent_category": "corporate_event",
      "intent_score": 100,
      "score_reasons": [
        "Seasonal event request",
        "Virtual or distributed team",
        "Corporate team-event intent",
        "Active research language",
        "Large-group signal",
        "Timing signal",
        "Commercial signal"
      ],
      "confidence": 0.95,
      "status": "drafted",
      "recommended_page": "/virtual-holiday-party-for-large-groups",
      "fingerprint": "1c7a123c676cf6e07da6a862b533b85686df7cea09c528a8e964fdff2bcc8d4d",
      "raw_data": {
        "provider": "reddit-approved-api",
        "query": "virtual corporate holiday event",
        "audience": "corporate",
        "automatic_publishing": false
      },
      "tracking_token": "7475b8da-60ab-4814-a3ba-cec05466743c"
    },
    "draft": {
      "id": "0a620103-7d36-426f-a89c-693cf8491430",
      "opportunity_id": "1adadd2c-f8c9-48eb-806e-46665dcc0ddb",
      "body_text": "A useful way to narrow this down is to confirm the date, time zone, group size, and desired format first. For a 60-minute event, allow about 5 minutes for arrival, 45–50 minutes for hosted play, and 5 minutes for awards. We run these at Teamtastic; this planning page may help: https://www.teamtastic.events/virtual-holiday-party-for-large-groups?utm_source=organic_intent&utm_medium=helpful_response&utm_campaign=organic_intent_radar&utm_content=7475b8da-60ab-4814-a3ba-cec05466743c",
      "tracked_url": "https://www.teamtastic.events/virtual-holiday-party-for-large-groups?utm_source=organic_intent&utm_medium=helpful_response&utm_campaign=organic_intent_radar&utm_content=7475b8da-60ab-4814-a3ba-cec05466743c",
      "status": "review"
    }
  },
  "providerCounts": {
    "search": 1,
    "enrichment": 1,
    "news": 1,
    "email": 1,
    "gmail": 11,
    "organic": 1
  },
  "records": {
    "prospects": 1,
    "drafts": 2,
    "messages": 4
  }
}$qa_payload$::jsonb);
grant select on qa_journey_input to service_role;
create temp table qa_journey_controls as select md5(to_jsonb(c)::text) hash from public.system_config c where id=true;
set local role service_role;

do $$
declare input jsonb; camp uuid:=gen_random_uuid();drun uuid:=gen_random_uuid();erun uuid:=gen_random_uuid();cand uuid;req uuid;p uuid;co uuid;seq uuid:=gen_random_uuid();enroll uuid:=gen_random_uuid();draft uuid:=gen_random_uuid();follow uuid:=gen_random_uuid();lead uuid:=gen_random_uuid();attempt uuid;r jsonb;snapshot jsonb;body text;accepted timestamptz:=now()-interval '1 hour';address text;
begin
 select payload into input from qa_journey_input;
 if exists(select 1 from public.system_config where id=true and(outbound_mode<>'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled or phase3_apollo_discovery_enabled or phase3_enrichment_enabled or phase3_research_enabled or phase3_scoring_enabled or phase3_drafting_enabled or warm_relationship_signals_enabled))then raise exception 'Combined test requires actual modules Off';end if;
 insert into public.eddie_campaigns(id,name,offer,landing_path,assets,created_by,approved_by,approved_at,research_status,targeting,candidate_limit)
 values(camp,'QA combined acquisition '||(input->>'fixtureTag'),'Synthetic acquisition journey only','/virtual-team-building','{}','qa','qa',now(),'researching','{"employee_min":25,"employee_max":250,"titles":["people operations"],"seniorities":["manager"],"locations":["United States"]}',1);
 insert into public.source_runs(id,provider,run_type,status) values(drun,'apollo','apollo_enrichment','started'),(erun,'apollo','apollo_enrichment','started');
 select jsonb_build_object('campaign',to_jsonb(c),'page',1,'limit',1) into snapshot from public.eddie_campaigns c where id=camp;
 insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(drun,'discovery',camp,snapshot);
 perform public.record_apollo_provider_result(drun,input->'discovery');r:=public.finalize_apollo_provider_result(drun);perform public.finalize_apollo_provider_result(drun);
 if r->>'created'<>'1' or (select count(*) from public.apollo_candidates where discovery_query->>'campaign_id'=camp::text)<>1 then raise exception 'Combined search replay/cap failed';end if;
 select id into cand from public.apollo_candidates where apollo_person_id=input->>'fixturePerson';
 perform public.finish_apollo_followon(drun);
 insert into public.enrichment_requests(provider,request_kind,status,apollo_candidate_id,attempts,request_payload)
 values('apollo','person_enrichment','processing',cand,1,jsonb_build_object('campaign_id',camp,'claimed_by_run_id',erun)) returning id into req;
 select jsonb_build_object('campaign',to_jsonb(c),'requests',jsonb_build_array(jsonb_build_object('id',req,'apollo_candidates',jsonb_build_object('apollo_person_id',input->>'fixturePerson')))) into snapshot from public.eddie_campaigns c where id=camp;
 insert into public.apollo_provider_attempts(run_id,kind,campaign_id,request) values(erun,'enrichment',camp,snapshot);
 perform public.record_apollo_provider_result(erun,input->'enrichment');r:=public.finalize_apollo_provider_result(erun);perform public.finalize_apollo_provider_result(erun);
 if r->>'completed'<>'1' then raise exception 'Combined enrichment failed';end if;
 select prospect_id,company_id into p,co from public.enrichment_requests where id=req;address:=input->'enrichment'->0->>'email';
 if not exists(select 1 from public.production_record_classification_status where record_type='prospect' and record_id=p and classification='research_seed') then raise exception 'Discovery/enrichment promoted a contact';end if;
 perform public.finish_apollo_followon(erun);
 -- Explicitly classify all downstream fixture records as QA; never promote a QA contact.
 update public.prospects set metadata=metadata||'{"synthetic_test":true}' where id=p;
 insert into public.production_record_classifications(record_type,record_id,classification,reason,actor,evidence) values('prospect',p,'test_qa','Rollback-only combined acquisition fixture','qa','{}');
 insert into public.signals(company_id,signal_type,source_url,observed_at,expires_at,strength,evidence,fingerprint)
 values(co,input->'signal'->>'signal_type',input->'signal'->>'source_url',now(),now()+interval '1 day',(input->'signal'->>'strength')::numeric,input->'signal'->>'evidence','qa-combined-signal:'||camp);
 r:=public.score_prospect(p);
 if r->>'scored'<>'true' or (r->>'score')::numeric<>84 or not exists(select 1 from public.prospect_score_history where prospect_id=p and score=84) then raise exception 'Connected real score/history mismatch: %',r;end if;
 insert into public.sequences(id,name) values(seq,'qa-combined-'||camp);
 insert into public.sequence_steps(sequence_id,step_number,delay_minutes,subject_template,body_template,status) values(seq,2,10,'QA next step','QA only','approved');
 insert into public.sequence_enrollments(id,sequence_id,prospect_id,status,current_step,next_action_at) values(enroll,seq,p,'active',0,now()-interval '2 hours');
 insert into public.outreach_drafts(id,prospect_id,campaign_id,subject,body_text,status,fingerprint,sequence_enrollment_id,sequence_step)
 values(draft,p,camp,input->'initial_draft'->>'subject',input->'initial_draft'->>'body_text','review','qa-combined-initial:'||camp,enroll,1);
 if(select current_step from public.sequence_enrollments where id=enroll)<>0 then raise exception 'Drafting moved sequence';end if;
 body:=input->'initial_draft'->>'body_text';
 body:=body||E'\n'||coalesce((select prospecting_postal_address from public.system_config where id=true),'');
 begin
  perform public.review_campaign_outreach(draft,'approve',input->'initial_draft'->>'subject',body,'Synthetic fixture must not be promoted','qa-owner');
  raise exception 'Synthetic QA was allowed into production approval';
 exception when raise_exception then
  if sqlerrm not in ('Prospect is not eligible for cold outreach','Include the configured business address, Teamtastic identity, and reply no thanks in the reviewed body') then raise;end if;
 end;
 if exists(select 1 from public.production_record_classification_status where record_type='prospect' and record_id=p and classification='production') then raise exception 'QA contact promoted';end if;
 if public.claim_campaign_outreach()<>'[]'::jsonb then raise exception 'Actual off sender claimed a draft';end if;
 -- Trusted backend receipt fixture only. No approval switch or provider call is used.
 update public.outreach_drafts set status='sending',approved_at=now(),approved_by='qa-receipt-fixture' where id=draft;
 snapshot:=jsonb_build_object('from','qa@example.invalid','to',address,'subject',input->'initial_draft'->>'subject','text',input->'initial_draft'->>'body_text');
 r:=public.begin_marketing_email_attempt('approved-outreach/'||draft,'prospecting',draft,null,snapshot);attempt:=(r->>'attempt_id')::uuid;
 if r->>'allowed'<>'true' then raise exception 'Synthetic history claim failed: %',r;end if;
 perform public.settle_marketing_email_attempt(attempt,'qa-combined-send:'||camp,accepted,true,null);
 perform public.finalize_marketing_email_attempt(attempt);perform public.finalize_marketing_email_attempt(attempt);
 if(select count(*) from public.messages where provider_message_id='qa-combined-send:'||camp)<>1 or not exists(select 1 from public.sequence_enrollments where id=enroll and current_step=1 and next_action_at=accepted+interval '10 minutes') then raise exception 'Combined sent-history replay/follow-up clock failed';end if;
 insert into public.outreach_drafts(id,prospect_id,campaign_id,subject,body_text,status,approved_at,approved_by,fingerprint,sequence_enrollment_id,sequence_step)
 values(follow,p,camp,input->'followup_draft'->>'subject',input->'followup_draft'->>'body_text','approved',now(),'qa-receipt-fixture','qa-combined-followup:'||camp,enroll,2);
 if(select current_step from public.sequence_enrollments where id=enroll)<>1 then raise exception 'Reviewing a follow-up moved delivered step';end if;
 insert into public.leads(id,submission_id,name,email,email_normalized,prospect_id,lead_source,context,created_at)
 values(lead,gen_random_uuid(),'Combined acquisition QA',address,address,p,'event_quiz','{"synthetic_test":true}',now()-interval '2 days');
 insert into public.messages(prospect_id,direction,message_type,provider,provider_message_id,from_address,to_addresses,subject,body_text,status,classification,classification_confidence,classification_method,received_at)
 values(p,'inbound','inbound_reply','gmail','qa-combined-reply:'||camp,address,array['qa@example.invalid'],input->'reply'->>'subject',input->'reply'->>'body_text','received',input->'reply'->>'classification',(input->'reply'->>'classification_confidence')::numeric,input->'reply'->>'classification_method',now());
 if not exists(select 1 from public.sequence_enrollments where id=enroll and status='stopped_reply') or not exists(select 1 from public.outreach_drafts where id=follow and status='rejected') then raise exception 'Connected reply did not stop approved follow-up';end if;
 if not exists(select 1 from public.tasks where prospect_id=p and source='inbound_reply') then raise exception 'Reply review task missing';end if;
 if exists(select 1 from jsonb_array_elements(public.get_daily_action_queue()) x where x->>'prospect_id'=p::text) then raise exception 'QA contact leaked into production action queue';end if;
 insert into public.messages(prospect_id,direction,message_type,provider,provider_message_id,from_address,status,body_text,classification,classification_confidence,received_at)
 values(p,'inbound','inbound_reply','gmail','qa-combined-optout:'||camp,address,'received',input->'optout'->>'body_text',input->'optout'->>'classification',0.99,now());
 if not exists(select 1 from public.suppression_list where email_normalized=address) or not(select unsubscribed from public.leads where id=lead) then raise exception 'Optout did not stop prospect/nurture';end if;
 insert into public.messages(prospect_id,direction,message_type,provider,provider_message_id,from_address,status,classification,classification_confidence,received_at)
 values(p,'inbound','inbound_reply','gmail','qa-combined-later:'||camp,address,'received','pricing_request',0.9,now());
 if(select status from public.prospects where id=p)<>'suppressed' then raise exception 'Later interest erased suppression';end if;
 r:=public.reserve_email_send('prospecting',address);if r->>'allowed'='true' then raise exception 'Live cold reservation allowed';end if;
 r:=public.reserve_email_send('nurture',address);if r->>'allowed'='true' then raise exception 'Live nurture reservation allowed';end if;
 r:=public.queue_closed_lost_reactivations();if r->>'reason'<>'warm_relationship_signals_disabled' then raise exception 'Live warm queue did not stay paused';end if;
 if public.lead_nurture_stop_reason(lead) is null then raise exception 'Nurture stop missing';end if;
 declare oid uuid:=gen_random_uuid();sid uuid;op jsonb:=input->'organic'->'opportunity';dr jsonb:=input->'organic'->'draft';
 begin
  select id into sid from public.organic_sources where source_key='reddit-approved-api';
  insert into public.organic_opportunities(id,source_id,source_url,excerpt,status,intent_score,recommended_page,tracking_token,fingerprint,raw_data)
  values(oid,sid,op->>'source_url',op->>'excerpt','scored',(op->>'intent_score')::integer,op->>'recommended_page',(op->>'tracking_token')::uuid,'qa-combined-organic:'||camp,'{"synthetic_test":true}');
  perform public.save_organic_review_draft(oid,dr->>'body_text',dr->>'tracked_url');
  perform public.save_organic_review_draft(oid,dr->>'body_text',dr->>'tracked_url');
  if not exists(select 1 from public.organic_opportunities where id=oid and status='drafted') or (select count(*) from public.organic_response_drafts where opportunity_id=oid)<>1 then raise exception 'Combined organic review draft contract failed';end if;
 end;
end $$;
reset role;
do $$begin if(select hash from qa_journey_controls) is distinct from(select md5(to_jsonb(c)::text) from public.system_config c where id=true)then raise exception 'Configuration changed';end if;end$$;
rollback;
select 'PASS: connected real backend discovery/enrichment receipts, seed/QA boundaries, scoring/history, rendered draft contract, blocked QA approval, sent-history replay, follow-up timing, Gmail reply task/cold stop, opt-out/nurture suppression, later-interest protection, organic review-draft contract and unchanged live Off controls; all fixtures rolled back' evidence;
