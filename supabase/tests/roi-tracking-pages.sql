-- Run only in the isolated fictional fixture database; enclosing runner rolls back.
do $$declare t record;begin
 for t in select * from (values
 ('null',null::text,'Direct / unknown'),('empty','','Direct / unknown'),('plain','/game-show','/game-show'),
 ('tracking','/game-show?utm_source=google','/game-show'),('root','/?utm_source=chatgpt.com','/'),
 ('case and slash','/Case/?gclid=a&utm_medium=cpc','/Case/'),('repeated tracking','/p?utm_source=x&utm_source=y','/p'),
 ('empty query','/p?','/p'),('empty tracking value','/p?utm_source=','/p'),('upper key','/p?UTM_SOURCE=g','/p'),
 ('functional','/p?plan=enterprise&utm_source=x','/p?plan=enterprise&utm_source=x'),
 ('unknown tracking','/p?utm_unknown=x','/p?utm_unknown=x'),('encoded key','/p?%75tm_source=x','/p?%75tm_source=x'),
 ('absolute','https://www.teamtastic.events/p?utm_source=x','https://www.teamtastic.events/p?utm_source=x'),
 ('foreign authority','//other.invalid/p?utm_source=x','//other.invalid/p?utm_source=x'),
 ('fragment','/p?utm_source=x#section','/p?utm_source=x#section'),('fragment before query','/p#section?utm_source=x','/p#section?utm_source=x'),
 ('malformed empty key','/p?utm_source=x&&gclid=a','/p?utm_source=x&&gclid=a'),('missing equals','/p?utm_source','/p?utm_source'),
 ('dot path','/a/../b?utm_source=x','/a/../b?utm_source=x'),('encoded dot','/a/%2e%2e/b?utm_source=x','/a/%2e%2e/b?utm_source=x'),
 ('encoded value','/p?utm_source=a%26plan%3Dx','/p'),('unsupported selector','/p?campaign_id=42','/p?campaign_id=42'),
 ('overlong','/p?utm_source='||repeat('x',2048),'/p?utm_source='||repeat('x',2048)),
 ('too many tags','/p?'||repeat('utm_source=x&',32)||'utm_source=x','/p?'||repeat('utm_source=x&',32)||'utm_source=x')
 ) cases(name,input,expected) loop
  perform public.qa_assert('Page key: '||t.name,public.website_roi_page_key(t.input) is not distinct from t.expected);
 end loop;
end$$;

do $$declare r jsonb; row jsonb;begin
 r:=public.get_lead_source_roi(30);
 select value into strict row from jsonb_array_elements(r->'campaigns') where value->>'campaign'='qa' and value->>'landing_page'='/game-show';
 perform public.qa_assert('Tracking and plain inquiries join the exact cost page',(row->>'leads')::int=3);
 perform public.qa_assert('Duplicate session variants do not inflate visitors',(row->>'visitors')::int=2 and (row->>'engaged_visitors')::int=1);
 perform public.qa_assert('Same-prospect revenue counted once, old and unclassified payments excluded',(row->>'revenue')::numeric=600 and (row->>'deals')::int=2);
 perform public.qa_assert('Existing call/proposal/deposit signals preserved',(row->>'discovery_calls')::int=1 and (row->>'proposals_sent')::int=1 and (row->>'deposits')::int=2);
 perform public.qa_assert('Exact-page cost counted once and ratios accurate',(row->>'spend_cents')::int=10000 and (row->>'cost_per_lead')::numeric=33.33 and (row->>'roas')::numeric=6);
 perform public.qa_assert('QA and unclassified inquiries excluded',(r#>>'{summary,leads}')::int=5);
 perform public.qa_assert('Total actual ledger cost conserved',(r#>>'{summary,spend_cents}')::int=15000);
 perform public.qa_assert('Total revenue conserved',(r#>>'{summary,revenue}')::numeric=600);
 perform public.qa_assert('Campaigns never cross-attribute',exists(select 1 from jsonb_array_elements(r->'campaigns') where value->>'campaign'='qa2' and value->>'landing_page'='/game-show' and (value->>'leads')::int=1 and (value->>'spend_cents')::int=2000 and (value->>'revenue')::numeric=0));
 perform public.qa_assert('Legacy query cost remains explicit and unmatched',exists(select 1 from jsonb_array_elements(r->'campaigns') where value->>'landing_page'='/game-show?utm_source=legacy-cost' and (value->>'spend_cents')::int=3000 and (value->>'leads')::int=0 and value->'cost_per_lead'='null'::jsonb));
 perform public.qa_assert('Functional query inquiry is not merged',exists(select 1 from jsonb_array_elements(r->'campaigns') where value->>'landing_page'='/pricing?utm_source=google&plan=enterprise' and (value->>'leads')::int=1));
 perform public.qa_assert('Functional query visit is not guessed',exists(select 1 from jsonb_array_elements(r->'campaigns') where value->>'landing_page'='/pricing?plan=enterprise&utm_source=google' and (value->>'visitors')::int=1));
 perform public.qa_assert('Version and normalization scope transparent',r#>>'{landing_page_matching,version}'='tracking_only_v1' and (r#>>'{landing_page_matching,normalized_leads}')::int=3 and r#>>'{landing_page_matching,cost_keys_unchanged}'='true');
 perform public.qa_assert('Complete original rows preserved',public.qa_original_rows_hash()=(select rows_hash from qa_baseline));
 perform public.qa_assert('Existing report permissions preserved',(select proacl::text from pg_proc where oid='public.get_lead_source_roi(integer)'::regprocedure)=(select function_acl from qa_baseline));
 perform public.qa_assert('Both functions remain invoker',not exists(select 1 from pg_proc where oid in('public.get_lead_source_roi(integer)'::regprocedure,'public.website_roi_page_key(text)'::regprocedure) and prosecdef));
 perform public.qa_assert('Helper private to server',not has_function_privilege('anon','public.website_roi_page_key(text)','EXECUTE') and not has_function_privilege('authenticated','public.website_roi_page_key(text)','EXECUTE') and has_function_privilege('service_role','public.website_roi_page_key(text)','EXECUTE'));
 perform public.qa_assert('Helper immutable and empty search path',(select provolatile='i' and proconfig=array['search_path=""'] from pg_proc where oid='public.website_roi_page_key(text)'::regprocedure));
end$$;
set role service_role;
select public.qa_assert('Permitted server report can execute',(public.get_lead_source_roi(30)#>>'{summary,leads}')::int=5);
reset role;
set role anon;
do $$begin
 begin perform public.get_lead_source_roi(30);raise exception 'Anonymous report allowed';exception when insufficient_privilege then raise notice 'PASS: Anonymous report denied';end;
 begin perform public.website_roi_page_key('/p?utm_source=x');raise exception 'Anonymous helper allowed';exception when insufficient_privilege then raise notice 'PASS: Anonymous helper denied';end;
end$$;
reset role;
set role authenticated;
do $$begin
 begin perform public.get_lead_source_roi(30);raise exception 'Authenticated report allowed';exception when insufficient_privilege then raise notice 'PASS: Authenticated report denied';end;
 begin perform public.website_roi_page_key('/p?utm_source=x');raise exception 'Authenticated helper allowed';exception when insufficient_privilege then raise notice 'PASS: Authenticated helper denied';end;
end$$;
reset role;
