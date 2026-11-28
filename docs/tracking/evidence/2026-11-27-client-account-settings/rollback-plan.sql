-- Forward rollback plan. Approval required; removes only these exact reviewed guards.
begin;
do $$begin assert md5((select prosrc from pg_proc where oid='private.guard_client_contact_profile_fields()'::regprocedure))='edf0b67b01d065a4f043a6b5635a3ad1' and md5((select prosrc from pg_proc where oid='private.guard_client_account_profile_fields()'::regprocedure))='8a715408a7f0c60761952efc173933e8','Profile guard source changed since review';end $$;
drop trigger a_guard_client_contact_profile_fields on public.client_contacts;
drop trigger a_guard_client_account_profile_fields on public.clients;
drop function private.guard_client_contact_profile_fields();
drop function private.guard_client_account_profile_fields();
commit;
