-- Private working copy. Brief approval and approval of the final article are separate.
create table public.search_blog_drafts (
  suggestion_id uuid primary key references public.search_content_suggestions(id),
  scheduled_week date unique,
  revision uuid not null default gen_random_uuid(),
  status text not null check (status in ('writing','failed','review','approved','rejected')),
  title text,
  description text,
  body text,
  requested_by text not null,
  updated_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  check (
    (status in ('writing','failed') and title is null and description is null and body is null)
    or (status in ('review','approved','rejected') and title is not null and description is not null and body is not null
      and length(title) between 1 and 160 and length(description) between 1 and 300 and length(body) between 200 and 30000)
  ),
  check (
    (status in ('approved','rejected') and decided_by is not null and decided_at is not null)
    or (status not in ('approved','rejected') and decided_by is null and decided_at is null)
  )
);
alter table public.search_blog_drafts enable row level security;
revoke all on public.search_blog_drafts from public, anon, authenticated;
grant select,insert,update on public.search_blog_drafts to service_role;
