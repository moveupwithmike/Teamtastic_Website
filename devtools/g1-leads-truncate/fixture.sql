-- Representative fictional fixture only, not a production schema/policy clone.
create table public.leads(id integer primary key,full_name text not null check(full_name like 'G1 FICTIONAL %'),status text not null default 'new');
comment on table public.leads is 'G1_DISPOSABLE_FIXTURE_v1';
insert into public.leads(id,full_name) select n,'G1 FICTIONAL LEAD '||n from generate_series(1,10) n;
alter table public.leads enable row level security;
create policy g1_fixture_staff_only on public.leads for all to authenticated using(session_user='g1_staff') with check(session_user='g1_staff');
grant usage on schema public to anon,authenticated,service_role;
grant select,insert,update,delete,truncate,references,trigger,maintain on public.leads to authenticated,service_role;
