begin;
do $qa$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); q jsonb; base jsonb:=public.get_daily_action_queue(); cfg text; 
begin
 select md5(to_jsonb(s)::text) into cfg from public.system_config s;
 insert into public.tasks(id,title,status,priority,due_at,source) values
 (a,'[EDDY QA 1129] Inbound review','open','normal',now(),'inbound_reply'),
 (b,'[EDDY QA 1129] Urgent review','open','urgent',now()-interval '1 day','eddy_ops_qa_1129'),
 (c,'[EDDY QA 1129] Future review','open','normal',now()+interval '1 day','eddy_ops_qa_1129');
 q:=public.get_daily_action_queue();
 if jsonb_array_length(q)<>jsonb_array_length(base)+3 then raise exception 'queue insert count failed'; end if;
 if (select ord from jsonb_array_elements(q) with ordinality x(item,ord) where item->>'id'=a::text)>=(select ord from jsonb_array_elements(q) with ordinality x(item,ord) where item->>'id'=b::text) then raise exception 'inbound priority failed';end if;
 update public.tasks set status='in_progress' where id=a;
 if not exists(select 1 from jsonb_array_elements(public.get_daily_action_queue()) x where x->>'id'=a::text) then raise exception 'in progress hidden';end if;
 update public.tasks set status='completed' where id=a;
 update public.tasks set status='cancelled' where id=b;
 q:=public.get_daily_action_queue();
 if exists(select 1 from jsonb_array_elements(q)x where x->>'id' in (a::text,b::text)) then raise exception 'closed actions remained';end if;
 if jsonb_array_length(q)<>jsonb_array_length(base)+1 then raise exception 'completion count failed';end if;
 if (select md5(to_jsonb(s)::text) from public.system_config s)<>cfg then raise exception 'controls changed';end if;
end $qa$;
rollback;
select 'PASS: real queue inclusion, ordering, in-progress visibility, completion/cancellation removal; transaction rolled back' as evidence, (select count(*) from public.tasks where title like '[EDDY QA 1129]%') as qa_rows_remaining;
