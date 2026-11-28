-- All report fixtures roll back. No email, provider or scheduled job is invoked.
begin;
set local role service_role;
do $$
declare
  report_id uuid;
  report_before jsonb;
begin
  if exists(select 1 from public.system_config where id=true and
    (outbound_mode <> 'off' or prospecting_enabled or nurture_enabled or sequence_followups_enabled or phase4_email_enabled or social_master_enabled or advertising_master_enabled or daily_report_voice_brief_enabled)) then
    raise exception 'This regression requires sending and voice switches off';
  end if;
  if not exists(select 1 from storage.buckets where id='daily-report-audio' and public=false) then raise exception 'Audio bucket is not private'; end if;
  insert into public.daily_reports(report_date,status,subject,summary)
  values('2099-11-22','draft','QA rollback only','{"open_actions":3}') returning id into report_id;
  select to_jsonb(r)-array['audio_url','transcript','voice_brief_status','voice_brief_error'] into report_before from public.daily_reports r where id=report_id;
  update public.daily_reports set transcript='QA transcript',audio_url='2099-11-22.mp3',voice_brief_status='ready' where id=report_id;
  if (select transcript <> 'QA transcript' or audio_url <> '2099-11-22.mp3' or voice_brief_status <> 'ready' from public.daily_reports where id=report_id) then raise exception 'Ready audio contract failed'; end if;
  update public.daily_reports set voice_brief_status='unavailable', voice_brief_error='QA provider unavailable' where id=report_id;
  if (select to_jsonb(r)-array['audio_url','transcript','voice_brief_status','voice_brief_error'] from public.daily_reports r where id=report_id) is distinct from report_before then raise exception 'Voice changes altered the written report'; end if;
  begin
    update public.daily_reports set voice_brief_status='invalid' where id=report_id;
    raise exception 'Invalid voice status accepted';
  exception when check_violation then null;
  end;
end $$;
rollback;
