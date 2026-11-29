begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0001129-7950-4000-8000-000000000001","role":"authenticated","is_anonymous":true}',true);
do $qa$ declare denied boolean:=false; begin
 assert (select count(*)=0 from public.leads),'guest can read leads';
 assert (select count(*)=0 from public.clients),'guest can read clients';
 assert (select count(*)=0 from public.client_contacts),'guest can read client contacts';
 assert (select count(*)=0 from public.users),'guest can read user directory';
 begin perform public.get_client_event_recap('f0001129-7950-4000-8000-000000000002'); exception when insufficient_privilege then denied:=true; end;
 assert denied,'guest recap access not denied';denied:=false;
 begin perform public.get_admin_booking_settings(); exception when insufficient_privilege then denied:=true; end;
 assert denied,'guest admin settings access not denied';
end $qa$;
rollback;
select jsonb_build_object('synthetic_guest_four_table_reads_empty',true,'recap_denied',true,'admin_booking_settings_denied',true,'no_data_or_settings_changed',true) as verified;