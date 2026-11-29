begin;
do $qa$
declare account_id uuid:=gen_random_uuid(); voice_id uuid:=gen_random_uuid(); draft_id uuid:=gen_random_uuid(); cfg text; before_items bigint; before_publish bigint;
begin
 select md5(to_jsonb(c)::text) into cfg from public.system_config c;
 select count(*) into before_items from public.distribution_items;
 select count(*) into before_publish from public.distribution_publishing_log;
 insert into public.social_accounts(id,platform,account_name,account_type,destination,provider_id,credentials,requires_manual_post,write_enabled,status)
 values(account_id,'linkedin','EDDY QA 1129 disconnected draft destination','company_page','https://example.invalid/eddy-qa',null,'{}',true,false,'disconnected');
 insert into public.social_voice_entries(id,kind,label,body,source,enabled,approved_by,approved_at)
 values(voice_id,'fact','EDDY QA 1129 review wording','EDDY QA sample wording only','rollback QA',false,null,null);
 if exists(select 1 from public.social_voice_entries where id=voice_id and enabled and approved_at is not null and approved_by is not null) then raise exception 'review copy became eligible';end if;
 insert into public.distribution_items(id,platform_account_id,title,channel,audience,target_page,body_text,utm_source,utm_medium,utm_campaign,utm_content,tracked_url,status,format,content_objective,funnel_stage,hook,caption,cta,media,destination,publish_mode,scheduled_for,requires_manual_post,source_evidence,voice_sources,fingerprint,decision) select draft_id,account_id,r.title,r.channel,r.audience,r.target_page,r.body_text,r.utm_source,r.utm_medium,r.utm_campaign,r.utm_content,r.tracked_url,r.status,r.format,r.content_objective,r.funnel_stage,r.hook,r.caption,r.cta,r.media,r.destination,r.publish_mode,r.scheduled_for,r.requires_manual_post,r.source_evidence,r.voice_sources,r.fingerprint,r.decision from jsonb_populate_record(null::public.distribution_items,$eddy_qa_json${"title":"EDDY QA draft","channel":"linkedin","audience":"","target_page":"/about","body_text":"EDDY QA hook\nEDDY QA sample caption\nRequest an event quote.","utm_source":"linkedin","utm_medium":"organic_distribution","utm_campaign":"social_2026_11","utm_content":"eddy-qa-draft","tracked_url":"https://www.teamtastic.events/about?utm_source=linkedin&utm_medium=organic_distribution&utm_campaign=social_2026_11&utm_content=eddy-qa-draft","status":"draft","format":"text","content_objective":null,"funnel_stage":null,"hook":"EDDY QA hook","caption":"EDDY QA sample caption","cta":"Request an event quote.","media":[],"destination":"https://example.invalid/qa","publish_mode":"now","scheduled_for":null,"requires_manual_post":true,"source_evidence":{"generated_by":"office","created_by":"owner@example.invalid"},"voice_sources":[],"fingerprint":"social:65e1b105-e112-40fb-9b31-d9d89129d8d6","decision":{"generated_by":"office","automatic_publishing":false}}$eddy_qa_json$::jsonb) r;
 if not exists(select 1 from public.distribution_items d join public.social_accounts a on a.id=d.platform_account_id where d.id=draft_id and d.status='draft' and d.requires_manual_post and d.approved_at is null and d.published_at is null and a.status='disconnected' and not a.write_enabled and a.credentials='{}') then raise exception 'unsafe draft setup';end if;
 if (select count(*) from public.distribution_items)<>before_items+1 then raise exception 'draft count mismatch';end if;
 if (select count(*) from public.distribution_publishing_log)<>before_publish then raise exception 'publishing attempt made';end if;
 if (select md5(to_jsonb(c)::text) from public.system_config c)<>cfg then raise exception 'operating controls changed';end if;
end $qa$;
rollback;
select 'PASS: schema-compatible disconnected/no-token destination, review-only voice, draft with no approval/publish, no publish attempt or flag change; rolled back' as evidence,
(select count(*) from public.social_accounts) as accounts_after,
(select count(*) from public.social_voice_entries) as voice_after,
(select count(*) from public.distribution_items) as items_after,
(select md5(to_jsonb(c)::text) from public.system_config c) as config_hash;
