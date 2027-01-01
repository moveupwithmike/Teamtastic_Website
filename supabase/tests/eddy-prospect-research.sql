-- Empty disposable fixture only. No API, mail or provider connections.
\ir fixtures/eddy-rebooking.sql
alter table prospects add first_name text;
create table companies(id uuid, name text, domain text, employee_count int, lifecycle_stage text);
create table latest_production_record_classifications(record_type text,record_id uuid,classification text);
create table protected_lead_searches(id uuid, completed_at timestamptz,created_count int,
  employee_min int,employee_max int,provider text,status text,approved_at timestamptz,
  approved_by text,prepare_receipt_id uuid,run_receipt_id uuid,max_contacts int,result jsonb);
create table apollo_candidates(id uuid,apollo_person_id text,first_name text,company_name text,
  job_title text,status text,discovery_query jsonb,company_domain text,company_employee_count int);
create table manual_apollo_enrichments(id uuid,candidate_id uuid,person_id text,search_id uuid,status text,result jsonb);
create table signals(id uuid,company_id uuid,observed_at timestamptz,expires_at timestamptz,evidence text,
  source_url text,raw_data jsonb,reviewed_at timestamptz,reviewed_by text);
grant select on companies,latest_production_record_classifications,protected_lead_searches,
  apollo_candidates,manual_apollo_enrichments,signals to service_role;
\ir ../migrations/20270101141614_eddy_prospect_research.sql

do $$begin
  if exists(select from (values ('anon'),('authenticated')) roles(r) where
      has_function_privilege(r,'public.get_eddy_prospect_research(uuid[])','execute')
      or has_function_privilege(r,'automation.eddy_research_separate(uuid)','execute'))
    or has_column_privilege('service_role','eddy_review.historical_contacts','work_email','select')
    or exists(select from pg_proc where proname='get_eddy_prospect_research' and (prosecdef or provolatile<>'s'))
    then raise exception 'Research access escaped'; end if;
end $$;

select gen_random_uuid() as s, gen_random_uuid() as a, gen_random_uuid() as m,
  gen_random_uuid() as p,gen_random_uuid() as c,gen_random_uuid() as t \gset
insert into protected_lead_searches values(:'s',now(),3,50,500,'apollo','completed',now(),'reviewer',
  gen_random_uuid(),gen_random_uuid(),5,'{"discovery_only":true,"outreach_sent":false}');
insert into apollo_candidates values(:'a','provider-secret','River','Juniper Works','Head of People','enriched',
  jsonb_build_object('protected_search_id',:'s'::text),'juniperworks.com',100);
insert into apollo_candidates values(gen_random_uuid(),'person-2','Robin','Amber Group','Events Manager',
  'discovered',jsonb_build_object('protected_search_id',:'s'::text),null,null);
insert into apollo_candidates values(gen_random_uuid(),'person-3','Cameron','Amber Group','HR',
  'discovered',jsonb_build_object('protected_search_id',:'s'::text),null,null);
insert into apollo_candidates values(gen_random_uuid(),'unscoped','Private','Unknown','Staff','discovered',
  '{"protected_search_id":null}',null,null);
insert into manual_apollo_enrichments select gen_random_uuid(),id,apollo_person_id,:'s','no_match','{}'
  from apollo_candidates where first_name='Cameron';
insert into manual_apollo_enrichments values(:'m',:'a','provider-secret',:'s','completed',
  jsonb_build_object('research_only',true,'send_enabled',false,'matched',true,'prospect_id',:'p'::text,
    'company_id',:'c'::text,'review_task_id',:'t'::text));
insert into companies values(:'c','Juniper Works','juniperworks.com',100,'prospect');
insert into prospects(id,company_id,email,email_normalized,first_name,full_name,job_title,status,source,metadata)
  values(:'p',:'c','contact@juniperworks.com','contact@juniperworks.com','River','River Private','Head of People',
  'qualified','apollo',jsonb_build_object('manual_enrichment_id',:'m'::text,'apollo_person_id','provider-secret','email_status','verified'));
insert into tasks(id,source,prospect_id,status) values(:'t','manual_apollo_enrichment',:'p','open');
insert into production_record_classification_status(record_type,record_id,classification)
  values('task',:'t','research_seed'),('prospect',:'p','research_seed');
insert into signals values(gen_random_uuid(),:'c',now(),now()+interval '1 day','Juniper Works plans team building',
  'https://juniperworks.com/news','{"private":"Private","article_seen_at":"today"}',null,null);
insert into signals values(gen_random_uuid(),gen_random_uuid(),now(),now()+interval '1 day','Private',null,null,null,null);

create function pg_temp.verify_research(search_id uuid, expected text) returns void language plpgsql as $$
declare snapshot jsonb;
begin
  set local role service_role;
  snapshot:=public.get_eddy_prospect_research(array[search_id]);
  reset role;
  if snapshot::text ~ '(Private|provider-secret|@|unscoped|article_seen_at)'
    or (expected='missing' and (snapshot->'people'<>'[]' or snapshot->'searches'<>'[]'))
    or (expected<>'missing' and (jsonb_array_length(snapshot->'people')<>3
      or not (snapshot->'people' @> jsonb_build_array(jsonb_build_object('stage',expected)))
      or not (snapshot->'people' @> '[{"stage":"no_match"},{"stage":"discovery"}]')))
    or (expected='held' and snapshot::text ~ '(River|Juniper)')
    or jsonb_array_length(snapshot->'signals')<>(case when expected='enriched' then 1 else 0 end)
    then raise exception 'Unexpected research output for %',expected; end if;
end $$;
select pg_temp.verify_research(:'s','enriched');
select pg_temp.verify_research(gen_random_uuid(),'missing');
savepoint clean;
update protected_lead_searches set status='queued';
select pg_temp.verify_research(:'s','missing');
rollback to clean;
insert into suppression_list values('contact@juniperworks.com');
select pg_temp.verify_research(:'s','held');
rollback to clean;
insert into eddy_review.historical_contacts(workbook_sha256,source_row,work_email,record_date,source_status,evidence_match)
  values(repeat('a',64),8,'CONTACT@JUNIPERWORKS.COM',current_date,'Verify details','email');
select pg_temp.verify_research(:'s','held');
rollback to clean;
update prospects set status='previous_inquiry';
select pg_temp.verify_research(:'s','held');
rollback to clean;
update production_record_classification_status set classification='test_qa' where record_type='prospect';
select pg_temp.verify_research(:'s','held');
rollback to clean;
update companies set domain='other.com';
select pg_temp.verify_research(:'s','held');
rollback to clean;
update manual_apollo_enrichments set person_id='wrong' where status='completed';
select pg_temp.verify_research(:'s','held');
rollback to clean;
insert into latest_production_record_classifications values('task',:'t','production');
select pg_temp.verify_research(:'s','held');
rollback to clean;
do $$begin
  if exists(select from outreach_drafts) or exists(select from sales_response_drafts)
    or exists(select from messages) or exists(select from sequence_enrollments)
    or (select count(*) from tasks)<>1 then raise exception 'Unexpected write'; end if;
end $$;
rollback;
