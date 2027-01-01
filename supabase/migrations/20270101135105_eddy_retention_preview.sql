-- Read-only internal previews. Empty by design. No evidence writer, backfill,
-- scheduled jobs, saved drafts or delivery permissions in this release.
set local lock_timeout='3s';

create table eddy_review.preview_evidence (
  owner_id uuid not null,
  kind text not null check (kind in ('customer','lost')),
  source_id uuid not null,
  prospect_id uuid not null,
  address_digest bytea not null check (octet_length(address_digest)=32),
  permission_reference uuid not null,
  permission_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  -- Owner checked both sides of the thread, the organizer and any deferral.
  history_checked_at timestamptz not null,
  primary key(owner_id,kind,source_id),
  check(permission_at<=history_checked_at and history_checked_at<expires_at)
);
alter table eddy_review.preview_evidence enable row level security;
revoke all on eddy_review.preview_evidence from public,anon,authenticated,service_role;

-- Keep both the historical list and evidence references private. Never accept
-- a browser-supplied address. Only disclose a coarse decision for this source.
create function automation.eddy_preview_check(reviewer uuid, purpose text, source_key uuid, person_key uuid)
returns text language sql stable security definer set search_path='' as $$
  select case
    when exists(select from eddy_review.historical_contacts h
      where lower(btrim(h.work_email))=p.email_normalized
        or lower(btrim(h.contact_name))=lower(btrim(p.full_name))) then 'identity'
    when v.permission_reference is null or v.revoked_at is not null
      or v.permission_at>now() or v.expires_at<=now() then 'permission'
    when v.history_checked_at not between now()-interval '1 hour' and now()
      or greatest(p.updated_at,d.updated_at,d.lost_at,d.won_at)>v.history_checked_at
      -- A matching address on an unlinked or differently linked thread
      -- requires manual identity resolution, even with a fresh sync.
      or exists(select from public.messages m where m.prospect_id is distinct from p.id
         and exists(select from unnest(array[m.from_address] || coalesce(m.to_addresses,'{}')
            || coalesce(m.cc_addresses,'{}')) a where lower(btrim(a))=p.email_normalized))
      or exists(select from public.messages m where m.prospect_id=p.id and
        (greatest(m.created_at,m.updated_at,m.received_at,m.sent_at) is null
         or greatest(m.created_at,m.updated_at,m.received_at,m.sent_at)>=v.history_checked_at
         or coalesce(m.direction,'') not in ('inbound','outbound')
         or (m.direction='outbound' and (m.sent_at is null or coalesce(m.status,'') not in ('sent','delivered')))
         or (m.direction='inbound' and (m.received_at is null or m.classification is null
             or m.classification in ('out_of_office','not_now','not_interested','complaint','legal','unsubscribe'))))
      ) then 'history'
    else 'verified' end
  from public.eddy_sales_prospects p
  join public.eddy_sales_deals d on d.prospect_id=p.id
  left join eddy_review.preview_evidence v on v.owner_id=reviewer and v.kind=purpose
    and v.source_id=source_key and v.prospect_id=p.id
    and v.address_digest=sha256(convert_to(p.email_normalized,'UTF8'))
  where p.id=person_key and (
    (purpose='lost' and d.id=source_key and d.outcome='lost' and d.stage='closed_lost')
    or (purpose='customer' and d.outcome='won' and exists(select from public.rebooking_eligibilities r
      where r.id=source_key and r.completed_deal_id=d.id and r.status='pending')))
$$;
revoke all on function automation.eddy_preview_check(uuid,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function automation.eddy_preview_check(uuid,text,uuid,uuid) to service_role;

-- One statement snapshot. Reuse every Phase 2C hold and return only one
-- candidate for the same server-side calendar calculation. No raw history.
create function public.get_eddy_retention_preview(reviewer uuid, purpose text, source_key uuid)
returns jsonb language sql stable security invoker set search_path='' set jit=off
set join_collapse_limit=1 set from_collapse_limit=1 as $$
with snapshot as materialized (select public.get_eddy_retention_timing() as s),
candidate as (
  select s,item from snapshot cross join lateral jsonb_array_elements(s->'rows') item
  where s->>'version'='1' and (s->>'total')::int=jsonb_array_length(s->'rows')
    and jsonb_array_length(s->'rows')<=500
    and item->>'id'=source_key::text and item->>'kind'=purpose and item->'hold'='null'::jsonb
    and (case purpose when 'customer' then item->>'ready' when 'lost' then item->>'due' end)::timestamptz<=now()
), checked as (
  select s,item,p.id,p.full_name,c.name,d.package_name,
    case
      when (select count(*)=1 and bool_and(coalesce(status='healthy' and
        last_synced_at between now()-interval '1 hour' and now(),false))
        from public.mailbox_sync_state where provider='gmail') is not true then 'mailbox'
      when exists(select from public.sales_response_drafts x where
          (x.prospect_id=p.id or x.deal_id=d.id or lower(btrim(x.recipient_email))=p.email_normalized)
          and coalesce(x.status,'') not in ('sent','cancelled','discarded'))
        or exists(select from public.outreach_drafts x where x.prospect_id=p.id
          and coalesce(x.status,'') not in ('sent','cancelled','rejected','discarded'))
        or exists(select from public.proposals x where (x.prospect_id=p.id or x.deal_id=d.id
          or lower(btrim(x.recipient_email))=p.email_normalized)
          and coalesce(x.status,'') not in ('sent','expired','cancelled'))
        then 'competing'
      else automation.eddy_preview_check(reviewer,purpose,source_key,p.id)
    end decision
  from candidate
  left join public.rebooking_eligibilities r on purpose='customer' and r.id=source_key and r.status='pending'
  join public.eddy_sales_deals d on d.id=case when purpose='customer' then r.completed_deal_id else source_key end
  join public.eddy_sales_prospects p on p.id=d.prospect_id
  left join public.companies c on c.id=p.company_id
)
select coalesce((select case when decision='verified' then
    jsonb_build_object('decision',decision,'prospect',id,'person',full_name,'company',name,'interest',package_name,
      'timing',jsonb_build_object('version',1,'asOf',s->'asOf','total',1,'lostDays',s->'lostDays','rows',jsonb_build_array(item)))
  else jsonb_build_object('decision',decision) end from checked),jsonb_build_object('decision','changed'))
$$;
revoke all on function public.get_eddy_retention_preview(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_eddy_retention_preview(uuid,text,uuid) to service_role;
