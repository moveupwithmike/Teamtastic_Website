-- Restore only missing Website source definitions. Every restored source is off.
-- Existing source choices, commercial approval and system switches are untouched.
insert into public.signal_sources(provider,display_name,source_kind,enabled,config)
values('gdelt','GDELT public news index','news',false,'{"endpoint":"https://api.gdeltproject.org/api/v2/doc/doc","format":"json","mode":"artlist"}')
on conflict(provider) do nothing;
insert into public.organic_sources(source_key,source_type,display_name,enabled,config,daily_cap)
values
 ('reddit-approved-api','reddit_api','Reddit approved API',false,'{"queries":["virtual team building","corporate holiday party","remote team event"],"excluded_terms":[],"blocked_communities":[],"minimum_capture_score":45,"maximum_post_age_days":30}',10),
 ('manual','manual','Manual opportunity intake',false,'{}',25),
 ('existing-signals','existing_signal','Existing Teamtastic signals',false,'{}',10)
on conflict(source_key) do nothing;

-- Draft and opportunity status commit together, serialized per opportunity.
-- Replays preserve reviewed/rejected/published work instead of replacing it.
create function public.save_organic_review_draft(p_opportunity_id uuid,p_body_text text,p_tracked_url text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare o public.organic_opportunities%rowtype; d public.organic_response_drafts%rowtype;
begin
 select * into o from public.organic_opportunities where id=p_opportunity_id for update;
 if o.id is null then raise exception 'Organic opportunity missing'; end if;
 if o.status not in ('new','scored','review','drafted') or o.expires_at<=now() then
   return jsonb_build_object('saved',false,'reason','opportunity_not_draftable');
 end if;
 select * into d from public.organic_response_drafts where opportunity_id=o.id order by created_at desc limit 1;
 if d.id is not null then
   if d.status in ('draft','review') and o.status<>'drafted' then
     update public.organic_opportunities set status='drafted',updated_at=now() where id=o.id;
   end if;
   return jsonb_build_object('saved',true,'existing',true,'draft_id',d.id,'status',d.status);
 end if;
 if nullif(btrim(p_body_text),'') is null or length(p_body_text)>10000 or
    nullif(btrim(p_tracked_url),'') is null or p_tracked_url not like 'https://www.teamtastic.events/%' or
    position('utm_content='||o.tracking_token::text in p_tracked_url)=0 then raise exception 'Organic draft content or tracking link invalid'; end if;
 insert into public.organic_response_drafts(opportunity_id,body_text,tracked_url,status,fingerprint,decision)
 values(o.id,p_body_text,p_tracked_url,'review',encode(sha256(convert_to(o.id::text||'|helpful-response-v1','UTF8')),'hex'),'{"generated_by":"deterministic_template","automatic_publishing":false}') returning * into d;
 update public.organic_opportunities set status='drafted',updated_at=now() where id=o.id;
 return jsonb_build_object('saved',true,'existing',false,'draft_id',d.id,'status','review');
end; $$;
revoke all on function public.save_organic_review_draft(uuid,text,text) from public,anon,authenticated;
grant execute on function public.save_organic_review_draft(uuid,text,text) to service_role;

create function public.organic_drafts_needing_recovery(p_source_id uuid,p_min_score integer,p_limit integer)
returns table(id uuid,tracking_token uuid,recommended_page text)
language sql stable security invoker set search_path='' as $$
 select o.id,o.tracking_token,o.recommended_page from public.organic_opportunities o
 where o.source_id=p_source_id and o.status in ('scored','review','drafted') and o.expires_at>now() and o.intent_score>=p_min_score
   and not exists(select 1 from public.organic_response_drafts d where d.opportunity_id=o.id)
 order by o.created_at,o.id limit greatest(0,least(coalesce(p_limit,0),25));
$$;
revoke all on function public.organic_drafts_needing_recovery(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.organic_drafts_needing_recovery(uuid,integer,integer) to service_role;
