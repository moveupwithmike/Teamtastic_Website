alter table public.email_send_counters drop constraint email_send_counters_message_type_check;
alter table public.email_send_counters add constraint email_send_counters_message_type_check check (
  message_type in ('inbound_confirmation','nurture','prospecting','client_lifecycle','internal_notification','booking','proposal','office_sign_in')
);

-- Called only after the server checks the Office email allowlist and claims its per-recipient cooldown.
create function public.reserve_office_sign_in(p_message_type text,p_recipient text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  new_count integer;
begin
  if p_message_type<>'office_sign_in' or nullif(trim(p_recipient),'') is null then
    return jsonb_build_object('allowed',false,'reason','invalid_sign_in_request');
  end if;
  if not exists(select 1 from public.system_config where id=true and master_enabled) then
    return jsonb_build_object('allowed',false,'reason','master_kill_switch');
  end if;
  insert into public.email_send_counters(send_date,message_type)
    values(current_date,'office_sign_in') on conflict(send_date,message_type) do nothing;
  update public.email_send_counters set reserved_count=reserved_count+1,updated_at=now()
    where send_date=current_date and message_type='office_sign_in' and reserved_count<50
    returning reserved_count into new_count;
  if new_count is null then
    return jsonb_build_object('allowed',false,'reason','daily_cap_reached');
  end if;
  return jsonb_build_object('allowed',true,'reason','reserved','count',new_count,'cap',50);
end
$$;
revoke all on function public.reserve_office_sign_in(text,text) from public,anon,authenticated;
grant execute on function public.reserve_office_sign_in(text,text) to service_role;
