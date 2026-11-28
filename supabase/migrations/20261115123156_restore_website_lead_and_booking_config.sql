-- Restore the website's lead insert contract on shared databases where the
-- family funnel columns are missing. Existing audience values remain intact.
alter table public.leads
  add column if not exists audience_type text,
  add column if not exists group_name text;

update public.leads
set audience_type = case
  when lead_source in ('michael_family_concierge', 'family_trivia_starter') then 'family'
  when lower(coalesce(context->>'audience_type', context->>'audience', '')) = 'friends' then 'friends'
  when lower(coalesce(context->>'audience_type', context->>'audience', '')) in ('private', 'other_private_event') then 'other_private_event'
  else 'corporate'
end
where audience_type is null;

alter table public.leads
  alter column audience_type set default 'corporate',
  alter column audience_type set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conrelid = 'public.leads'::regclass
      and conname = 'leads_audience_type_check'
  ) then
    alter table public.leads add constraint leads_audience_type_check
      check (audience_type in ('corporate', 'family', 'friends', 'other_private_event'));
  end if;
end
$$;

insert into public.booking_settings (id, minimum_notice_minutes)
values (true, 240)
on conflict (id) do nothing;

insert into public.booking_types (
  slug, name, description, duration_minutes, buffer_before_minutes,
  buffer_after_minutes, zoom_enabled, active, sort_order
)
values (
  'intro-call-15', '15-minute planning call',
  'A quick conversation about your team, goals, timing, and best-fit Teamtastic experience.',
  15, 5, 10, true, true, 10
)
on conflict (slug) do nothing;

notify pgrst, 'reload schema';
