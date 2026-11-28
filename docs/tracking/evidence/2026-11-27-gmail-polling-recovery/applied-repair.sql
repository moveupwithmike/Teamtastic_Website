begin;
do $$
declare placeholder jsonb; incident uuid; recovered_at timestamptz; latest_failure timestamptz;
begin
 select last_synced_at into recovered_at from public.mailbox_sync_state
 where mailbox='michael@tryteamtastic.com' and provider='gmail' and status='healthy' and last_error is null and last_synced_at>now()-interval '10 minutes';
 if recovered_at is null then raise exception 'Fresh verified mailbox recovery required';end if;
 select max(created_at) into latest_failure from public.agent_log where agent_name='gmail-reply-ingestion' and action='poll_inbox' and outcome in('failed','escalated');
 if not exists(select 1 from public.agent_log where agent_name='gmail-reply-ingestion' and action='poll_inbox' and outcome='completed' and decision->>'mailbox'='michael@tryteamtastic.com' and created_at>latest_failure and created_at>now()-interval '10 minutes') then raise exception 'Fresh completed poll after all failures required';end if;
 select to_jsonb(s) into placeholder from public.mailbox_sync_state s where mailbox='unverified' and provider='gmail' and status='syncing' and last_synced_at is null and last_history_id is null and last_message_internal_date is null and metadata='{}'::jsonb for update;
 if placeholder is null then raise exception 'Expected empty placeholder changed; do not delete';end if;
 update public.production_incidents set status='resolved',resolved_at=now(),updated_at=now(),resolution='Verified recovered: one Google OAuth HTTP 500 on November 25; next scheduled poll succeeded, followed by continuing successful polls. Tested and deployed bounded OAuth server-error retries and identity-only checkpoint writes. Fresh live polling passed; empty unverified placeholder archived and removed.'
 where id='d2a6fdc1-0b9a-4b61-976e-c17187dfe2ba' and status='open' and source_type='agent_log' and source_id='12042' and fingerprint='agent:gmail-reply-ingestion:poll_inbox:Google OAuth HTTP 500: internal_failure' returning id into incident;
 if incident is null then raise exception 'Expected Gmail incident changed; do not resolve';end if;
 insert into public.production_incident_updates(incident_id,update_type,note,actor,metadata) values(incident,'resolved','Scoped Gmail recovery: fresh authenticated poll and exact deployed-source checks passed; all 40 tests and rollback-only reply/opt-out controls pass. No outbound sends or operating-control changes.','codex-maintenance',jsonb_build_object('verified_mailbox','michael@tryteamtastic.com','recovered_at',recovered_at,'archived_placeholder',placeholder,'evidence','docs/tracking/evidence/2026-11-27-gmail-polling-recovery/verification.json'));
 delete from public.mailbox_sync_state where mailbox='unverified' and provider='gmail' and last_synced_at is null and last_history_id is null and last_message_internal_date is null and metadata='{}'::jsonb;
 if not found then raise exception 'Placeholder removal did not complete';end if;
 if exists(select 1 from public.tasks where source='production_incident' and fingerprint='incident:task:'||incident::text and status in('open','in_progress')) then raise exception 'Incident owner task did not close';end if;
 if (select md5(jsonb_agg(to_jsonb(s) order by id)::text) from public.system_config s)<>'23b51ca78390989a6b4688d82044e10d' then raise exception 'Operating controls changed';end if;
end $$;
commit;
