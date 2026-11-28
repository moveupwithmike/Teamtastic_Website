-- Keep the Website Office task paired with its incident throughout recovery.
-- Invoker rights and exact source/fingerprint matching preserve task ownership.
create or replace function automation.sync_website_incident_task() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status='resolved' and old.status is distinct from 'resolved' then
    update public.tasks set status='completed',updated_at=now()
    where source='production_incident' and fingerprint='incident:task:'||new.id and status in ('open','in_progress');
  elsif new.status='open' and old.status='resolved' then
    update public.tasks set status='open',due_at=now(),updated_at=now()
    where source='production_incident' and fingerprint='incident:task:'||new.id and status in ('completed','cancelled');
  end if;
  return new;
end $$;
revoke all on function automation.sync_website_incident_task() from public,anon,authenticated;
grant execute on function automation.sync_website_incident_task() to service_role;
drop trigger if exists sync_website_incident_task on public.production_incidents;
create trigger sync_website_incident_task after update of status on public.production_incidents
for each row execute function automation.sync_website_incident_task();

-- Repair only tasks whose linked incident is already resolved.
update public.tasks t set status='completed',updated_at=now()
from public.production_incidents i
where i.status='resolved' and t.source='production_incident'
  and t.fingerprint='incident:task:'||i.id and t.status in ('open','in_progress');
