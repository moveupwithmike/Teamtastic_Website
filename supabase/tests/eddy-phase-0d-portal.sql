-- Local model of six shared portal policies and session/profile protections.
-- Synthetic identities only. Does not install the hosted permission prototype.
begin;
\ir ../../devtools/hosted-restricted-login-review/public-network-guard.sql
create role authenticated;
create role anon;
create role service_role bypassrls;
create table public.clients(id uuid primary key,name text,primary_prospect_id uuid);
create table public.client_contacts(id uuid primary key,client_id uuid,user_id uuid,name text,phone text,email text,portal_role text,updated_at timestamptz);
grant select,insert,update,delete on public.clients,public.client_contacts to authenticated,service_role;
alter table public.clients enable row level security;
alter table public.client_contacts enable row level security;
\ir fixtures/eddy-portal-policies.sql
grant select on public.users to authenticated;
do $$
declare actor uuid:=gen_random_uuid(); neighbor uuid:=gen_random_uuid(); company uuid:=gen_random_uuid(); foreign_company uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid();
begin
 insert into users values(actor,true,'client'),(neighbor,true,'client');
 insert into auth.sessions values(sid,actor,now()+interval '1 day');
 insert into clients values(company,'Alpha',null),(foreign_company,'Beta',null);
 insert into client_contacts values(gen_random_uuid(),company,actor,'One',null,null,'client_admin',now()),(gen_random_uuid(),foreign_company,neighbor,'Two',null,null,'member',now());
 perform set_config('qa.uid',actor::text,true);
 perform set_config('qa.sid',sid::text,true);
 perform set_config('qa.anonymous','false',true);
 set local role authenticated;
 if (select count(*) from clients)<>1 or not exists(select from clients where id=company) or (select count(*) from client_contacts)<>1 then raise exception 'Own scope failed'; end if;
 update client_contacts set phone='test' where user_id=actor;
 if not found then raise exception 'Contact update failed'; end if;
 update clients set name='Alpha 2' where id=company;
 if not found then raise exception 'Organization profile update failed'; end if;
 begin
  update clients set primary_prospect_id=gen_random_uuid() where id=company;
  raise exception 'Protected prospect field changed';
 exception when insufficient_privilege then null; end;
 begin
  update client_contacts set portal_role='other' where user_id=actor;
  raise exception 'Protected role field changed';
 exception when insufficient_privilege then null; end;
 perform set_config('qa.anonymous','true',true);
 if exists(select from clients) or exists(select from client_contacts) then raise exception 'Anonymous access'; end if;
 perform set_config('qa.anonymous','false',true);
 reset role;
 update auth.sessions set not_after=now()-interval '1 hour';
 set local role authenticated;
 if exists(select from clients) or exists(select from client_contacts) then raise exception 'Expired access'; end if;
 reset role;
 update auth.sessions set not_after=null;
 update users set active=false where id=actor;
 set local role authenticated;
 if exists(select from clients) or exists(select from client_contacts) then raise exception 'Inactive access'; end if;
 reset role;
 update users set active=true,role='admin' where id=actor;
 set local role authenticated;
 if (select count(*) from clients)<>2 or (select count(*) from client_contacts)<>2 then raise exception 'Staff role denied'; end if;
 reset role;
 set local role anon;
 begin perform 1 from public.clients;raise exception 'Anonymous role grant';exception when insufficient_privilege then null;end;
 reset role;
 set local role service_role;
 if (select count(*) from clients)<>2 then raise exception 'Service denied'; end if;
 reset role;
end $$;
rollback;
