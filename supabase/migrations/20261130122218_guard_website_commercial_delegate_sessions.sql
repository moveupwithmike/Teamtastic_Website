-- Add session validity to Website commercial authority; existing service-role pathways and business bodies are retained.

do $source_guard$ begin

if md5(pg_get_functiondef('private.finalize_event_request_conversion(uuid,uuid,timestamp with time zone)'::regprocedure))<>'7fd3d24f3707481b85fd8aca865d2af4' then raise exception 'Commercial function changed; refresh review';end if;

if md5(pg_get_functiondef('private.get_lead_conversion_deals(uuid)'::regprocedure))<>'5fa90e35a4afd1032f34295b53e3f36b' then raise exception 'Commercial function changed; refresh review';end if;

if md5(pg_get_functiondef('public.merge_clients(uuid,uuid,text)'::regprocedure))<>'b15c0b345aebaff49f483569947d63d2' then raise exception 'Commercial function changed; refresh review';end if;

if md5(pg_get_functiondef('public.preview_client_merge(uuid,uuid)'::regprocedure))<>'fffe97de37fa45c8c9d1382c06fa25af' then raise exception 'Commercial function changed; refresh review';end if;

if md5(pg_get_functiondef('public.create_or_resolve_client(text,text,text,text,text,text,uuid,uuid,text,text,text,text,text,boolean,text,boolean)'::regprocedure))<>'d118fe1314158bad12985146d3507afc' then raise exception 'Commercial function changed; refresh review';end if;

if md5(pg_get_functiondef('public.create_client_with_admin_contact(jsonb,jsonb)'::regprocedure))<>'49b6958bab39033e6f4235be17e31b85' then raise exception 'Commercial function changed; refresh review';end if;

if md5(pg_get_functiondef('public.create_commercial_handoff(uuid,text,jsonb,text,integer,timestamp with time zone,text,text,text,boolean,text,integer)'::regprocedure))<>'e3209f21e85c2211cb589292ba92fcb9' then raise exception 'Commercial function changed; refresh review';end if;

end;$source_guard$;

CREATE OR REPLACE FUNCTION private.finalize_event_request_conversion(p_request_id uuid, p_event_id uuid, p_expected_version timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(request_id uuid, event_id uuid, deal_id uuid, deal_link_outcome text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_request public.event_requests%rowtype;
  v_event public.events%rowtype;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' and not private.website_portal_identity_allowed() then
    raise exception 'Active staff sign-in required' using errcode='42501';
  end if;
  if not private.has_backoffice_role(array['admin'::text]) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into v_request from public.event_requests where id = p_request_id for update;
  if v_request.id is null then raise exception 'Event request not found'; end if;
  if v_request.converted_event_id is not null then
    if v_request.converted_event_id is distinct from p_event_id then
      raise exception 'Event request already converted';
    end if;
    select * into v_event from public.events where id = p_event_id for update;
    if v_event.id is null then raise exception 'Event not found'; end if;
    if v_event.client_id is distinct from v_request.client_id then
      raise exception 'Event and request must belong to the same client';
    end if;
    if v_request.deal_id is not null and not exists (
      select 1 from public.deals d where d.id = v_request.deal_id
        and d.client_id = v_request.client_id and d.event_id = v_event.id
    ) then
      raise exception 'Linked deal does not match the converted event';
    end if;
    -- A retry of the same committed link is read-only, even with its old version.
    return query select v_request.id, v_event.id, v_request.deal_id,
      case when v_request.deal_id is null then 'unlinked' else 'linked' end;
    return;
  end if;
  if p_expected_version is not null and v_request.updated_at is distinct from p_expected_version then
    raise exception 'Event request changed; refresh and try again' using errcode = '40001';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null then raise exception 'Event not found'; end if;
  if v_event.client_id is distinct from v_request.client_id then
    raise exception 'Event and request must belong to the same client';
  end if;

  update public.event_requests
  set status = 'converted', converted_event_id = v_event.id, updated_at = now()
  where id = v_request.id;

  if v_request.deal_id is not null then
    update public.deals d
    set event_id = v_event.id,
        client_id = coalesce(d.client_id, v_request.client_id),
        stage = case when automation.deal_stage_rank(d.stage) < 90 then 'event_scheduled' else d.stage end,
        stage_source = case when automation.deal_stage_rank(d.stage) < 90 then 'event_request_conversion' else d.stage_source end,
        stage_source_id = case when automation.deal_stage_rank(d.stage) < 90 then v_request.id::text else d.stage_source_id end,
        next_action = case when automation.deal_stage_rank(d.stage) < 90 then 'Complete client onboarding and confirm event readiness' else d.next_action end,
        next_action_due_at = case when automation.deal_stage_rank(d.stage) < 90 then now() else d.next_action_due_at end,
        updated_at = now()
    where d.id = v_request.deal_id
      and (d.client_id is null or d.client_id = v_request.client_id);
    if not found then raise exception 'Linked deal does not belong to this client'; end if;
  end if;

  return query select v_request.id, v_event.id, v_request.deal_id,
    case when v_request.deal_id is null then 'unlinked' else 'linked' end;
end;
$function$;

CREATE OR REPLACE FUNCTION private.get_lead_conversion_deals(p_lead_id uuid)
 RETURNS TABLE(id uuid, title text, stage text, outcome text, prospect_id uuid, expected_value numeric, currency text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select d.id, d.title, d.stage, d.outcome, d.prospect_id, d.expected_value, d.currency
  from public.leads l
  join public.deals d on d.prospect_id = l.prospect_id
  where l.id = p_lead_id
    and private.website_portal_identity_allowed()
    and private.has_backoffice_role(array['admin'::text])
  order by (d.outcome = 'open') desc, d.updated_at desc
$function$;

CREATE OR REPLACE FUNCTION public.merge_clients(p_keep_client_id uuid, p_absorb_client_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := (select auth.uid());
  v_keep public.clients%rowtype;
  v_absorb public.clients%rowtype;
  v_preview jsonb;
  v_corr uuid := gen_random_uuid();
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' and not private.website_portal_identity_allowed() then
    raise exception 'Active staff sign-in required' using errcode='42501';
  end if;
  if not private.has_backoffice_role(array['admin']) then
    raise exception 'Admin merge access required' using errcode = '42501';
  end if;
  if p_keep_client_id = p_absorb_client_id then
    raise exception 'A client cannot be merged into itself' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'A merge reason is required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'teamtastic:client-merge:' || least(p_keep_client_id, p_absorb_client_id)::text, 0));
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'teamtastic:client-merge:' || greatest(p_keep_client_id, p_absorb_client_id)::text, 0));
  select * into v_keep from public.clients where id = p_keep_client_id for update;
  select * into v_absorb from public.clients where id = p_absorb_client_id for update;
  if v_keep.id is null or v_absorb.id is null then
    raise exception 'Both clients must exist' using errcode = 'P0002';
  end if;
  if v_absorb.status = 'merged' then
    return jsonb_build_object('status', 'no_op', 'reason', 'already_merged',
      'correlation_id', v_corr);
  end if;

  v_preview := public.preview_client_merge(v_keep.id, v_absorb.id);
  if v_preview->>'status' <> 'ready' then
    return jsonb_build_object('status', 'conflict_review_required',
      'keep_client_id', v_keep.id, 'absorb_client_id', v_absorb.id,
      'correlation_id', v_corr, 'preview', v_preview);
  end if;

  update public.client_contacts set client_id = v_keep.id where client_id = v_absorb.id;
  update public.client_saved_event_packages set client_id = v_keep.id where client_id = v_absorb.id;
  update public.event_requests set client_id = v_keep.id where client_id = v_absorb.id;
  update public.rebooking_eligibilities set client_id = v_keep.id where client_id = v_absorb.id;
  update public.tasks set client_id = v_keep.id where client_id = v_absorb.id;
  update public.events set client_id = v_keep.id where client_id = v_absorb.id;
  update public.client_conversions set client_id = v_keep.id where client_id = v_absorb.id;
  update public.deals set client_id = v_keep.id where client_id = v_absorb.id;
  update public.booking_change_requests set client_id = v_keep.id where client_id = v_absorb.id;
  update public.event_attendees set client_id = v_keep.id where client_id = v_absorb.id;
  update public.event_communications set client_id = v_keep.id where client_id = v_absorb.id;
  update public.event_result_snapshots set client_id = v_keep.id where client_id = v_absorb.id;
  update public.lifecycle_actions set client_id = v_keep.id where client_id = v_absorb.id;
  update public.commercial_handoffs set client_id = v_keep.id where client_id = v_absorb.id;
  update public.final_production_certifications set pilot_client_id = v_keep.id
    where pilot_client_id = v_absorb.id;

  insert into public.client_aliases(client_id, alias_client_id, created_by, reason)
  select v_keep.id, ca.alias_client_id, v_actor, btrim(p_reason)
  from public.client_aliases ca where ca.client_id = v_absorb.id
  on conflict (client_id, alias_client_id) do nothing;
  delete from public.client_aliases where client_id = v_absorb.id;
  insert into public.client_aliases(client_id, alias_client_id, created_by, reason)
  values (v_keep.id, v_absorb.id, v_actor, btrim(p_reason))
  on conflict (client_id, alias_client_id) do nothing;

  -- Retire the absorbed account before linking the survivor to its company so
  -- the future-one-active guard observes the transaction's intended end state.
  update public.clients
  set status = 'merged', dedupe_status = 'reviewed', updated_at = now()
  where id = v_absorb.id;

  update public.clients
  set domain = coalesce(nullif(domain, ''), v_absorb.domain),
      primary_contact_email = coalesce(nullif(primary_contact_email, ''), v_absorb.primary_contact_email),
      primary_contact_name = coalesce(nullif(primary_contact_name, ''), v_absorb.primary_contact_name),
      primary_contact_phone = coalesce(nullif(primary_contact_phone, ''), v_absorb.primary_contact_phone),
      billing_email = coalesce(nullif(billing_email, ''), v_absorb.billing_email),
      account_owner_id = coalesce(account_owner_id, v_absorb.account_owner_id),
      company_id = coalesce(company_id, v_absorb.company_id),
      dedupe_status = 'reviewed', updated_at = now()
  where id = v_keep.id;

  insert into public.client_merge_events(
    keep_client_id, absorb_client_id, actor_id, reason, correlation_id, conflicts, result, reviewed_at
  ) values (
    v_keep.id, v_absorb.id, v_actor, btrim(p_reason), v_corr,
    coalesce(v_preview->'field_conflicts', '[]'::jsonb), 'merged', now()
  );
  insert into public.staff_audit_events(
    actor_id, actor_role, action, target_type, target_id, reason, correlation_id, metadata
  ) values (
    v_actor, private.event_actor_role(v_actor), 'client_merge', 'client', v_keep.id,
    btrim(p_reason), v_corr,
    jsonb_build_object('absorb_client_id', v_absorb.id,
      'field_conflicts', v_preview->'field_conflicts',
      'relationship_counts', v_preview->'relationship_counts')
  );

  return jsonb_build_object('status', 'merged', 'keep_client_id', v_keep.id,
    'absorb_client_id', v_absorb.id, 'correlation_id', v_corr,
    'field_conflicts', v_preview->'field_conflicts');
end;
$function$;

CREATE OR REPLACE FUNCTION public.preview_client_merge(p_keep_client_id uuid, p_absorb_client_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_keep public.clients%rowtype;
  v_absorb public.clients%rowtype;
  v_conflicts jsonb := '[]'::jsonb;
  v_blockers jsonb := '[]'::jsonb;
  v_counts jsonb;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' and not private.website_portal_identity_allowed() then
    raise exception 'Active staff sign-in required' using errcode='42501';
  end if;
  if not private.has_backoffice_role(array['admin', 'support']) then
    raise exception 'Backoffice client review access required' using errcode = '42501';
  end if;
  if p_keep_client_id = p_absorb_client_id then
    raise exception 'A client cannot be merged into itself' using errcode = '22023';
  end if;
  select * into v_keep from public.clients where id = p_keep_client_id;
  select * into v_absorb from public.clients where id = p_absorb_client_id;
  if v_keep.id is null or v_absorb.id is null then
    raise exception 'Both clients must exist' using errcode = 'P0002';
  end if;

  if v_keep.company_id is not null and v_absorb.company_id is not null
     and v_keep.company_id <> v_absorb.company_id then
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
      'kind', 'company_identity_conflict', 'keep', v_keep.company_id,
      'absorb', v_absorb.company_id));
  end if;
  if coalesce(v_keep.branding_config, '{}'::jsonb) <> '{}'::jsonb
     and coalesce(v_absorb.branding_config, '{}'::jsonb) <> '{}'::jsonb
     and v_keep.branding_config <> v_absorb.branding_config then
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
      'kind', 'branding_conflict'));
  end if;
  if exists (
    select 1
    from public.client_contacts k
    join public.client_contacts a
      on lower(btrim(a.email)) = lower(btrim(k.email))
    where k.client_id = v_keep.id and a.client_id = v_absorb.id
  ) then
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
      'kind', 'duplicate_contact_email',
      'emails', (select coalesce(jsonb_agg(email order by email), '[]'::jsonb)
        from (
          select distinct lower(btrim(k.email)) as email
          from public.client_contacts k
          join public.client_contacts a
            on lower(btrim(a.email)) = lower(btrim(k.email))
          where k.client_id = v_keep.id and a.client_id = v_absorb.id
        ) q)));
  end if;

  if nullif(lower(btrim(coalesce(v_keep.primary_contact_email, ''))), '') is distinct from
     nullif(lower(btrim(coalesce(v_absorb.primary_contact_email, ''))), '') then
    v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
      'kind', 'primary_contact_email', 'keep', v_keep.primary_contact_email,
      'absorb', v_absorb.primary_contact_email));
  end if;
  if v_keep.account_owner_id is distinct from v_absorb.account_owner_id
     and v_absorb.account_owner_id is not null then
    v_conflicts := v_conflicts || jsonb_build_array(jsonb_build_object(
      'kind', 'account_owner', 'keep', v_keep.account_owner_id,
      'absorb', v_absorb.account_owner_id));
  end if;

  select jsonb_build_object(
    'contacts', (select count(*) from public.client_contacts where client_id = v_absorb.id),
    'deals', (select count(*) from public.deals where client_id = v_absorb.id),
    'events', (select count(*) from public.events where client_id = v_absorb.id),
    'event_requests', (select count(*) from public.event_requests where client_id = v_absorb.id),
    'event_history', (select count(*) from public.event_result_snapshots where client_id = v_absorb.id),
    'handoffs', (select count(*) from public.commercial_handoffs where client_id = v_absorb.id),
    'communications', (select count(*) from public.event_communications where client_id = v_absorb.id),
    'attendees', (select count(*) from public.event_attendees where client_id = v_absorb.id)
  ) into v_counts;

  return jsonb_build_object(
    'status', case when jsonb_array_length(v_blockers) = 0 then 'ready' else 'conflict_review_required' end,
    'keep_client', jsonb_build_object('id', v_keep.id, 'name', v_keep.name,
      'company_id', v_keep.company_id, 'status', v_keep.status),
    'absorb_client', jsonb_build_object('id', v_absorb.id, 'name', v_absorb.name,
      'company_id', v_absorb.company_id, 'status', v_absorb.status),
    'field_conflicts', v_conflicts,
    'blockers', v_blockers,
    'relationship_counts', v_counts
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_or_resolve_client(p_name text, p_primary_contact_name text DEFAULT NULL::text, p_primary_contact_email text DEFAULT NULL::text, p_primary_contact_phone text DEFAULT NULL::text, p_domain text DEFAULT NULL::text, p_website_url text DEFAULT NULL::text, p_company_id uuid DEFAULT NULL::uuid, p_account_owner_id uuid DEFAULT NULL::uuid, p_source text DEFAULT NULL::text, p_billing_email text DEFAULT NULL::text, p_company_size text DEFAULT NULL::text, p_industry text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_create_contact boolean DEFAULT true, p_portal_role text DEFAULT 'client_admin'::text, p_confirm_distinct boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := (select auth.uid());
  v_service boolean := coalesce((select auth.jwt())->>'role', '') = 'service_role';
  v_norm text := private.normalize_company_name(p_name);
  v_domain text := coalesce(private.client_domain(p_domain, p_primary_contact_email),
    private.client_domain(p_website_url, p_primary_contact_email));
  v_existing public.clients%rowtype;
  v_client public.clients%rowtype;
  v_contact public.client_contacts%rowtype;
  v_company public.companies%rowtype;
  v_company_name_match public.companies%rowtype;
  v_possible jsonb := '[]'::jsonb;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' and not private.website_portal_identity_allowed() then
    raise exception 'Active staff sign-in required' using errcode='42501';
  end if;
  if not (private.has_backoffice_role(array['admin']) or v_service) then
    raise exception 'Admin client management access required' using errcode = '42501';
  end if;
  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'Client name is required' using errcode = '22023';
  end if;
  if btrim(coalesce(p_primary_contact_email, '')) <> ''
     and p_primary_contact_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'A valid contact email is required' using errcode = '22023';
  end if;
  if coalesce(nullif(p_portal_role, ''), 'client_admin') not in ('client_admin','organizer','viewer') then
    raise exception 'Unsupported portal role' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'teamtastic:client-resolve:' || coalesce(p_company_id::text, v_domain, v_norm), 0));

  if p_company_id is not null then
    select * into v_company from public.companies where id = p_company_id for update;
    if v_company.id is null then
      raise exception 'Company not found' using errcode = 'P0002';
    end if;
    select * into v_existing from public.clients c
    where c.company_id = v_company.id and c.status = 'active'
    order by c.created_at, c.id limit 1 for update;
  end if;

  if v_existing.id is null then
    select * into v_existing from public.clients c
    where c.status = 'active' and c.normalized_name = v_norm
      and (
        (v_domain is not null and lower(c.domain) = v_domain)
        or (btrim(coalesce(p_primary_contact_email, '')) <> ''
          and lower(btrim(c.primary_contact_email)) = lower(btrim(p_primary_contact_email)))
      )
    order by c.created_at, c.id limit 1 for update;
  end if;

  if v_existing.id is not null then
    if p_company_id is not null and v_existing.company_id is not null
       and v_existing.company_id <> p_company_id then
      return jsonb_build_object('status', 'review_required', 'created', false,
        'reason', 'company_identity_conflict',
        'candidates', jsonb_build_array(jsonb_build_object(
          'client_id', v_existing.id, 'name', v_existing.name,
          'company_id', v_existing.company_id)));
    end if;
    if v_existing.company_id is null and p_company_id is not null then
      update public.clients set company_id = p_company_id, updated_at = now()
      where id = v_existing.id returning * into v_existing;
    end if;
    if p_create_contact and btrim(coalesce(p_primary_contact_email, '')) <> '' then
      insert into public.client_contacts(client_id, name, email, phone, portal_role,
        portal_invite_status)
      values (v_existing.id,
        coalesce(nullif(btrim(coalesce(p_primary_contact_name, '')), ''), v_existing.name),
        lower(btrim(p_primary_contact_email)), p_primary_contact_phone,
        coalesce(nullif(p_portal_role, ''), 'client_admin'), 'not_sent')
      on conflict (client_id, email) do update
        set name = coalesce(nullif(public.client_contacts.name, ''), excluded.name),
            phone = coalesce(public.client_contacts.phone, excluded.phone),
            updated_at = now()
      returning * into v_contact;
    end if;
    return jsonb_build_object('status', 'resolved_existing',
      'client_id', v_existing.id, 'contact_id', v_contact.id, 'created', false,
      'client', to_jsonb(v_existing),
      'reason', case when p_company_id is not null then 'company_id' else 'exact_match' end,
      'portal_invitation', jsonb_build_object('status', 'not_requested'));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'client_id', c.id, 'name', c.name, 'company_id', c.company_id,
    'matched_name', c.normalized_name = v_norm,
    'matched_domain', v_domain is not null and lower(c.domain) = v_domain
  ) order by c.created_at, c.id), '[]'::jsonb)
  into v_possible
  from public.clients c
  where c.status = 'active'
    and (c.normalized_name = v_norm
      or (v_domain is not null and lower(c.domain) = v_domain));

  if v_company.id is null and v_domain is not null then
    select * into v_company from public.companies co
    where lower(co.domain) = v_domain limit 1 for update;
  end if;
  if v_company.id is null then
    select * into v_company_name_match from public.companies co
    where private.normalize_company_name(co.name) = v_norm
    order by co.created_at, co.id limit 1 for update;
  end if;

  if not p_confirm_distinct and (
    jsonb_array_length(v_possible) > 0 or v_company_name_match.id is not null
  ) then
    return jsonb_build_object('status', 'review_required', 'created', false,
      'reason', 'possible_duplicate', 'candidates', v_possible,
      'company_candidate', case when v_company_name_match.id is null then null
        else jsonb_build_object('company_id', v_company_name_match.id,
          'name', v_company_name_match.name, 'domain', v_company_name_match.domain) end);
  end if;

  if v_company.id is null and p_confirm_distinct and v_company_name_match.id is not null
     and (v_domain is null or v_company_name_match.domain is null
       or lower(v_company_name_match.domain) = v_domain) then
    v_company := v_company_name_match;
  end if;
  if v_company.id is null then
    insert into public.companies(name, domain, website_url, industry, lifecycle_stage, source, metadata)
    values (btrim(p_name), v_domain, nullif(btrim(coalesce(p_website_url, '')), ''),
      p_industry, 'client', coalesce(p_source, 'admin_manual'),
      jsonb_build_object('created_by', v_actor,
        'created_from', coalesce(p_source, 'admin_manual')))
    returning * into v_company;
  else
    update public.companies
    set lifecycle_stage = case when lifecycle_stage in ('former_client','disqualified')
        then lifecycle_stage else 'client' end,
        updated_at = now()
    where id = v_company.id returning * into v_company;
  end if;

  -- Recheck under the company lock before insertion.
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'teamtastic:active-client-company:' || v_company.id::text, 0));
  select * into v_existing from public.clients c
  where c.company_id = v_company.id and c.status = 'active'
  order by c.created_at, c.id limit 1 for update;
  if v_existing.id is not null then
    return jsonb_build_object('status', 'resolved_existing',
      'client_id', v_existing.id, 'created', false, 'client', to_jsonb(v_existing),
      'reason', 'company_id',
      'portal_invitation', jsonb_build_object('status', 'not_requested'));
  end if;

  insert into public.clients(
    name, normalized_name, domain, primary_contact_name, primary_contact_email,
    primary_contact_phone, billing_email, company_size, industry, notes, status,
    company_id, account_owner_id, source, metadata, updated_at
  ) values (
    btrim(p_name), v_norm, v_domain, nullif(btrim(coalesce(p_primary_contact_name, '')), ''),
    nullif(lower(btrim(coalesce(p_primary_contact_email, ''))), ''),
    nullif(btrim(coalesce(p_primary_contact_phone, '')), ''),
    nullif(lower(btrim(coalesce(p_billing_email, ''))), ''), p_company_size,
    p_industry, p_notes, 'active', v_company.id, p_account_owner_id,
    coalesce(p_source, 'admin_manual'),
    jsonb_build_object('created_by', v_actor,
      'source', coalesce(p_source, 'admin_manual')), now()
  ) returning * into v_client;

  if p_create_contact and btrim(coalesce(p_primary_contact_email, '')) <> '' then
    insert into public.client_contacts(client_id, name, email, phone, portal_role,
      portal_invite_status)
    values (v_client.id,
      coalesce(nullif(btrim(coalesce(p_primary_contact_name, '')), ''), btrim(p_name)),
      lower(btrim(p_primary_contact_email)), p_primary_contact_phone,
      coalesce(nullif(p_portal_role, ''), 'client_admin'), 'not_sent')
    returning * into v_contact;
  end if;

  return jsonb_build_object('status', 'created', 'client_id', v_client.id,
    'company_id', v_company.id, 'contact_id', v_contact.id, 'created', true,
    'client', to_jsonb(v_client),
    'normalized_name', v_norm, 'domain', v_domain,
    'possible_duplicates_overridden', p_confirm_distinct and jsonb_array_length(v_possible) > 0,
    'portal_invitation', jsonb_build_object('status', 'not_requested'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_client_with_admin_contact(p_client jsonb, p_contact jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_result jsonb;
  v_client jsonb;
  v_contact jsonb;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' and not private.website_portal_identity_allowed() then
    raise exception 'Active staff sign-in required' using errcode='42501';
  end if;
  v_result := public.create_or_resolve_client(
    p_client->>'name', p_contact->>'name', p_contact->>'email', p_contact->>'phone',
    p_client->>'domain', p_client->>'website_url',
    nullif(p_client->>'company_id', '')::uuid,
    nullif(p_client->>'account_owner_id', '')::uuid,
    coalesce(p_client->>'source', 'event_wizard'), p_client->>'billing_email',
    p_client->>'company_size', p_client->>'industry', p_client->>'notes', true,
    coalesce(p_contact->>'portal_role', 'client_admin'),
    coalesce((p_client->>'confirm_distinct')::boolean, false)
  );
  if v_result->>'status' = 'review_required' then
    return v_result;
  end if;
  select to_jsonb(c) into v_client from public.clients c
    where c.id = (v_result->>'client_id')::uuid;
  if v_result->>'contact_id' is not null then
    select to_jsonb(cc) into v_contact from public.client_contacts cc
      where cc.id = (v_result->>'contact_id')::uuid;
  end if;
  return jsonb_build_object('client', v_client, 'contact', v_contact,
    'resolution', v_result,
    'portal_invitation', jsonb_build_object('status', 'not_requested'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_commercial_handoff(p_deal_id uuid, p_source_fingerprint text, p_package_info jsonb DEFAULT '{}'::jsonb, p_primary_contact_email text DEFAULT NULL::text, p_expected_participant_count integer DEFAULT NULL::integer, p_agreed_event_time timestamp with time zone DEFAULT NULL::timestamp with time zone, p_special_notes text DEFAULT NULL::text, p_event_title text DEFAULT NULL::text, p_client_name text DEFAULT NULL::text, p_is_paid boolean DEFAULT false, p_event_timezone text DEFAULT 'America/New_York'::text, p_duration_minutes integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := (select auth.uid());
  v_service boolean := coalesce((select auth.jwt())->>'role', '') = 'service_role';
  v_deal public.deals%rowtype;
  v_company public.companies%rowtype;
  v_client public.clients%rowtype;
  v_contact public.client_contacts%rowtype;
  v_handoff public.commercial_handoffs%rowtype;
  v_existing public.commercial_handoffs%rowtype;
  v_request public.event_requests%rowtype;
  v_event public.events%rowtype;
  v_resolution jsonb;
  v_company_id uuid;
  v_client_id uuid;
  v_hash text;
  v_corr uuid := gen_random_uuid();
  v_status text;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' and not private.website_portal_identity_allowed() then
    raise exception 'Active staff sign-in required' using errcode='42501';
  end if;
  if not (private.has_backoffice_role(array['admin']) or v_service) then
    raise exception 'Admin handoff access required' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_source_fingerprint, '')), '') is null then
    raise exception 'A source fingerprint is required' using errcode = '22023';
  end if;
  if p_expected_participant_count is not null and p_expected_participant_count <= 0 then
    raise exception 'Expected participant count must be positive' using errcode = '22023';
  end if;
  if p_duration_minutes not between 15 and 480 then
    raise exception 'Duration must be between 15 and 480 minutes' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_event_timezone) then
    raise exception 'Invalid event timezone' using errcode = '22023';
  end if;

  v_hash := pg_catalog.md5(jsonb_build_object(
    'deal_id', p_deal_id, 'package_info', coalesce(p_package_info, '{}'::jsonb),
    'primary_contact_email', lower(btrim(coalesce(p_primary_contact_email, ''))),
    'expected_participant_count', p_expected_participant_count,
    'agreed_event_time', p_agreed_event_time, 'event_title', btrim(coalesce(p_event_title, '')),
    'client_name', btrim(coalesce(p_client_name, '')), 'is_paid', coalesce(p_is_paid, false),
    'event_timezone', p_event_timezone, 'duration_minutes', p_duration_minutes
  )::text);
  perform pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'teamtastic:commercial-handoff:' || btrim(p_source_fingerprint), 0));
  select * into v_existing from public.commercial_handoffs
  where source_fingerprint = btrim(p_source_fingerprint) for update;
  if v_existing.id is not null then
    if v_existing.request_hash is not null and v_existing.request_hash <> v_hash then
      raise exception 'Handoff idempotency key was reused with different commercial data'
        using errcode = '22023';
    end if;
    return jsonb_build_object('status', 'replayed', 'handoff_id', v_existing.id,
      'event_request_id', v_existing.event_request_id, 'event_id', v_existing.event_id,
      'client_id', v_existing.client_id,
      'correlation_id', coalesce(v_existing.correlation_id, v_corr));
  end if;

  if p_deal_id is not null then
    select * into v_deal from public.deals where id = p_deal_id for update;
    if v_deal.id is null then raise exception 'Deal not found' using errcode = 'P0002'; end if;
    if v_deal.outcome <> 'won' and not coalesce(p_is_paid, false) then
      raise exception 'Deal is not won or paid' using errcode = '22023';
    end if;
    v_company_id := v_deal.company_id;
  elsif not coalesce(p_is_paid, false) then
    raise exception 'A handoff requires a won deal or verified payment' using errcode = '22023';
  end if;

  if v_company_id is not null then
    select * into v_company from public.companies where id = v_company_id;
    select * into v_client from public.clients
    where company_id = v_company_id and status = 'active'
    order by created_at, id limit 1;
    v_client_id := v_client.id;
  end if;

  if v_client_id is null then
    v_resolution := public.create_or_resolve_client(
      coalesce(nullif(btrim(coalesce(p_client_name, '')), ''),
        nullif(btrim(v_company.name), ''), 'New Commercial Client'),
      null, p_primary_contact_email, null, v_company.domain, v_company.website_url,
      v_company_id, v_actor, 'commercial_handoff', null, null, v_company.industry,
      p_special_notes, true, 'client_admin', false
    );
    if v_resolution->>'status' = 'review_required' then
      insert into public.commercial_handoffs(
        deal_id, company_id, source_transition, source_fingerprint, status,
        package_info, primary_contact_email, expected_participant_count,
        agreed_event_time, special_notes, created_by, request_hash, event_timezone,
        duration_minutes, correlation_id
      ) values (
        p_deal_id, v_company_id,
        case when coalesce(p_is_paid, false) then 'paid_won' else 'deal_won' end,
        btrim(p_source_fingerprint), 'blocked',
        coalesce(p_package_info, '{}'::jsonb) || jsonb_build_object(
          'identity_review', v_resolution),
        p_primary_contact_email, p_expected_participant_count, p_agreed_event_time,
        p_special_notes, v_actor, v_hash, p_event_timezone, p_duration_minutes, v_corr
      ) returning * into v_handoff;
      return jsonb_build_object('status', 'blocked', 'code', 'client_identity_review_required',
        'handoff_id', v_handoff.id, 'review', v_resolution, 'correlation_id', v_corr);
    end if;
    v_client_id := (v_resolution->>'client_id')::uuid;
  end if;

  select * into v_contact from public.client_contacts
  where client_id = v_client_id
    and (p_primary_contact_email is null
      or lower(btrim(email)) = lower(btrim(p_primary_contact_email)))
  order by created_at, id limit 1;

  insert into public.event_requests(
    client_id, requested_by_contact_id, title, event_type, preferred_date,
    preferred_time, participants_count, duration_hours, custom_requests,
    contact_name, contact_email, contact_phone, status, deal_id
  ) values (
    v_client_id, v_contact.id,
    coalesce(nullif(btrim(coalesce(p_event_title, '')), ''),
      nullif(btrim(v_deal.title), ''), 'Commercial event request'),
    'team_building',
    case when p_agreed_event_time is null then null
      else (p_agreed_event_time at time zone p_event_timezone)::date end,
    case when p_agreed_event_time is null then null
      else to_char(p_agreed_event_time at time zone p_event_timezone, 'HH24:MI') end,
    p_expected_participant_count, p_duration_minutes::numeric / 60,
    p_special_notes, v_contact.name, p_primary_contact_email, v_contact.phone,
    'pending', p_deal_id
  ) returning * into v_request;

  v_status := 'ready_for_operations';
  insert into public.commercial_handoffs(
    deal_id, company_id, client_id, event_request_id, source_transition,
    source_fingerprint, status, package_info, primary_contact_email,
    expected_participant_count, agreed_event_time, special_notes, created_by,
    request_hash, event_timezone, duration_minutes, correlation_id
  ) values (
    p_deal_id, v_company_id, v_client_id, v_request.id,
    case when coalesce(p_is_paid, false) then 'paid_won' else 'deal_won' end,
    btrim(p_source_fingerprint), v_status, coalesce(p_package_info, '{}'::jsonb),
    p_primary_contact_email, p_expected_participant_count, p_agreed_event_time,
    p_special_notes, v_actor, v_hash, p_event_timezone, p_duration_minutes, v_corr
  ) returning * into v_handoff;

  if nullif(btrim(coalesce(p_event_title, '')), '') is not null
     and p_agreed_event_time is not null then
    insert into public.events(
      title, client_id, status, event_type, mode, target_completion_time,
      scheduled_start_time, event_timezone, attendee_count, contact_email,
      settings, lifecycle_version, host_code, code, support_code, cohost_code,
      spectator_code, created_at, lifecycle_metadata
    ) values (
      btrim(p_event_title), v_client_id, 'draft', 'team_building', 'individual',
      p_duration_minutes, p_agreed_event_time, p_event_timezone,
      p_expected_participant_count, lower(btrim(p_primary_contact_email)),
      '{}'::jsonb, 1, private.generate_event_code(12), private.generate_event_code(10),
      private.generate_event_code(12), private.generate_event_code(12),
      private.generate_event_code(10), clock_timestamp(),
      jsonb_build_object('origin', 'commercial_handoff', 'handoff_id', v_handoff.id,
        'event_request_id', v_request.id, 'deal_id', p_deal_id,
        'source_fingerprint', btrim(p_source_fingerprint), 'correlation_id', v_corr,
        'commercial_scope', coalesce(p_package_info, '{}'::jsonb))
    ) returning * into v_event;
    update public.event_requests set status = 'converted', converted_event_id = v_event.id,
      updated_at = now() where id = v_request.id;
    update public.commercial_handoffs set event_id = v_event.id,
      status = 'draft_event_created', updated_at = now() where id = v_handoff.id;
    v_status := 'draft_event_created';
    if v_deal.id is not null then
      update public.deals set client_id = v_client_id, event_id = v_event.id,
        updated_at = now() where id = v_deal.id;
    end if;
  elsif v_deal.id is not null then
    update public.deals set client_id = v_client_id, updated_at = now()
    where id = v_deal.id;
  end if;

  insert into public.staff_audit_events(
    actor_id, actor_role, action, target_type, target_id, reason, correlation_id, metadata
  ) values (
    v_actor, coalesce(private.event_actor_role(v_actor), case when v_service then 'service_role' end),
    'commercial_handoff', 'commercial_handoff', v_handoff.id::text,
    'commercial work handed to operations', v_corr,
    jsonb_build_object('deal_id', p_deal_id, 'client_id', v_client_id,
      'event_request_id', v_request.id, 'event_id', v_event.id, 'status', v_status)
  );

  return jsonb_build_object('status', 'succeeded', 'handoff_status', v_status,
    'handoff_id', v_handoff.id, 'client_id', v_client_id,
    'event_request_id', v_request.id, 'event_id', v_event.id,
    'created_draft', v_event.id is not null, 'correlation_id', v_corr);
end;
$function$;
