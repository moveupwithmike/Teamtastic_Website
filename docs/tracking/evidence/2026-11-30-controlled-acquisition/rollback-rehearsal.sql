begin;
-- Central Website warm-signal guard. Sending/settings, signatures and grants are unchanged.
do $migration$
declare current_source text; guarded_source text;
needle constant text := $needle$  if v_prospect.id is null then return jsonb_build_object('recorded',false,'reason','prospect_not_found'); end if;$needle$;
replacement constant text := $replacement$  if v_prospect.id is null then return jsonb_build_object('recorded',false,'reason','prospect_not_found'); end if;
  if v_prospect.status in ('suppressed','not_interested','disqualified')
     or exists(select 1 from public.suppression_list s where s.email_normalized=coalesce(v_prospect.email_normalized,lower(trim(v_prospect.email)))) then
    return jsonb_build_object('recorded',false,'reason','suppressed_or_ineligible_prospect','send_enabled',false);
  end if;$replacement$;
begin
 current_source:=pg_get_functiondef('automation.record_warm_relationship_signal(uuid,text,text,text,timestamp with time zone,uuid,uuid,text,numeric,jsonb,text)'::regprocedure);
 if md5(current_source)<>'0b1b41a14acdcc4b85265bb51efebe5b' then raise exception 'Warm function changed since review; refresh source before applying';end if;
 guarded_source:=replace(current_source,needle,replacement);
 if guarded_source=current_source then raise exception 'Warm guard insertion point not found';end if;
 execute guarded_source;
end;
$migration$;

do $rollback$
declare current_source text; restored_source text;
guard_fragment constant text := $guard$  if v_prospect.id is null then return jsonb_build_object('recorded',false,'reason','prospect_not_found'); end if;
  if v_prospect.status in ('suppressed','not_interested','disqualified')
     or exists(select 1 from public.suppression_list s where s.email_normalized=coalesce(v_prospect.email_normalized,lower(trim(v_prospect.email)))) then
    return jsonb_build_object('recorded',false,'reason','suppressed_or_ineligible_prospect','send_enabled',false);
  end if;$guard$;
original_fragment constant text := $original$  if v_prospect.id is null then return jsonb_build_object('recorded',false,'reason','prospect_not_found'); end if;$original$;
begin
 current_source:=pg_get_functiondef('automation.record_warm_relationship_signal(uuid,text,text,text,timestamptz,uuid,uuid,text,numeric,jsonb,text)'::regprocedure);
 if md5(current_source)<>'4010899ead7518dc08d262cd143ff894' then raise exception 'Warm function changed since release; refresh rollback';end if;
 restored_source:=replace(current_source,guard_fragment,original_fragment);
 if md5(restored_source)<>'0b1b41a14acdcc4b85265bb51efebe5b' then raise exception 'Rollback source mismatch';end if;
 execute restored_source;
end;
$rollback$;

select md5(pg_get_functiondef('automation.record_warm_relationship_signal(uuid,text,text,text,timestamptz,uuid,uuid,text,numeric,jsonb,text)'::regprocedure))='0b1b41a14acdcc4b85265bb51efebe5b' exact_original_restored;
rollback;