-- Restore the Website morning-brief contract without scheduling or enabling voice/outbound work.
alter table public.daily_reports
  add column if not exists audio_url text,
  add column if not exists transcript text,
  add column if not exists voice_brief_status text check (voice_brief_status in ('pending','ready','unavailable')),
  add column if not exists voice_brief_error text;
alter table public.system_config
  add column if not exists daily_report_voice_brief_enabled boolean not null default false;
insert into storage.buckets (id,name,public) values ('daily-report-audio','daily-report-audio',false)
  on conflict (id) do nothing;
