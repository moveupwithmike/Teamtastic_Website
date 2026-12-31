-- Standalone bootstrap for fresh databases. The production staging table already
-- exists in a separate reporting migration. Do not modify the sales queue here.
set local lock_timeout = '3s';
create schema if not exists eddy_review;
revoke all on schema eddy_review from public, anon, authenticated, service_role;
create table if not exists eddy_review.historical_contacts (
  workbook_sha256 text not null check (workbook_sha256 ~ '^[0-9a-f]{64}$'),
  source_row integer not null check (source_row >= 8),
  company_group integer check (company_group > 0),
  company_label text,
  contact_name text,
  work_email text,
  event_partner text,
  record_date date not null,
  source_status text not null check (source_status in ('Verify details','Find work email','On hold')),
  evidence_match text not null check (evidence_match in ('name','email','unmatched','unavailable')),
  review_status text not null default 'pending' check (review_status in ('pending','buyer','organizer','participant','unknown','exclude','hold')),
  staged_at timestamptz not null default now(),
  primary key (workbook_sha256, source_row),
  check (source_status <> 'On hold' or review_status='hold')
);
alter table eddy_review.historical_contacts enable row level security;
revoke all on eddy_review.historical_contacts from public, anon, authenticated, service_role;

-- Private evidence is loaded separately by the owner. No contact records in Git.
create table eddy_review.hosted_evidence (
  workbook_sha256 text not null,
  source_row integer not null,
  role_signal text not null check (role_signal in (
    'booking','repeat','contact','organizer','prizes','link','setup','invoice',
    'payment','feedback','feedbackRequest','reminder','reply','research'
  )),
  activity text,
  related_date date,
  primary key (workbook_sha256, source_row),
  foreign key (workbook_sha256, source_row)
    references eddy_review.historical_contacts(workbook_sha256, source_row),
  check (role_signal <> 'repeat' or related_date is not null),
  check (related_date not between date '2026-01-01' and date '2026-02-28')
);
alter table eddy_review.hosted_evidence enable row level security;
revoke all on eddy_review.hosted_evidence from public, anon, authenticated, service_role;

-- PG 15+. Resolve private objects via the invoker view only. No schema USAGE,
-- table-wide privileges, work email access, or write path for the server.
grant select (workbook_sha256, source_row, company_group, company_label,
  contact_name, event_partner, record_date, source_status, evidence_match, review_status)
  on eddy_review.historical_contacts to service_role;
grant select (workbook_sha256, source_row, role_signal, activity, related_date)
  on eddy_review.hosted_evidence to service_role;

create view public.eddy_previously_hosted
with (security_invoker = true, security_barrier = true) as
select c.source_row, c.company_group, c.company_label, c.contact_name, c.event_partner,
       c.record_date, c.source_status, c.evidence_match, c.review_status,
       e.role_signal, e.activity, e.related_date
from eddy_review.historical_contacts c
left join eddy_review.hosted_evidence e using (workbook_sha256, source_row)
where c.workbook_sha256 = 'ab5b0f555971bf85b1d269a7336bcf364bab63d1ddb6a2d0199e34422d75b062'
  and c.record_date not between date '2026-01-01' and date '2026-02-28';

revoke all on public.eddy_previously_hosted from public, anon, authenticated, service_role;
grant select on public.eddy_previously_hosted to service_role;
