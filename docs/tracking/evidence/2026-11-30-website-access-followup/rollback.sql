-- Reverse second migration before first. These restore confirmed weaknesses; not routine cleanup.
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

-- Operational rollback: restores the previous access weaknesses. Do not run as routine cleanup.

alter policy "Admins manage experience proposals" on public."event_experience_proposals" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));

alter policy "Client contacts read their experience proposals" on public."event_experience_proposals" using ((EXISTS ( SELECT 1
   FROM (events e
     JOIN client_contacts cc ON ((cc.client_id = e.client_id)))
  WHERE ((e.id = event_experience_proposals.event_id) AND (cc.user_id = ( SELECT auth.uid() AS uid))))));

alter policy "Admins manage booking change requests" on public."booking_change_requests" using (private.has_backoffice_role(ARRAY['admin'::text])) with check (private.has_backoffice_role(ARRAY['admin'::text]));

alter policy "Client contacts view their booking change requests" on public."booking_change_requests" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = booking_change_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid))))));

alter policy "Client organizers create booking change requests" on public."booking_change_requests" with check ((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = booking_change_requests.event_id)))
  WHERE ((cc.id = booking_change_requests.requested_by_contact_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = booking_change_requests.client_id) AND (e.client_id = booking_change_requests.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text]))))));

alter policy "Admins manage saved event packages" on public."client_saved_event_packages" using (private.has_backoffice_role(ARRAY['admin'::text])) with check (private.has_backoffice_role(ARRAY['admin'::text]));

alter policy "Client contacts view their saved event packages" on public."client_saved_event_packages" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id)))));

alter policy "Client organizers create saved event packages" on public."client_saved_event_packages" with check ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.id = client_saved_event_packages.created_by_contact_id) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text]))))));

alter policy "Client organizers delete saved event packages" on public."client_saved_event_packages" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text]))))));

alter policy "Client organizers update saved event packages" on public."client_saved_event_packages" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) with check ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = client_saved_event_packages.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text]))))));

alter policy "Admins manage event attendees" on public."event_attendees" using (private.has_backoffice_role(ARRAY['admin'::text])) with check (private.has_backoffice_role(ARRAY['admin'::text]));

alter policy "Client contacts view their event attendees" on public."event_attendees" using ((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (e.client_id = event_attendees.client_id)))));

alter policy "Client organizers create event attendees" on public."event_attendees" with check ((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.id = event_attendees.created_by_contact_id) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])) AND (e.client_id = event_attendees.client_id)))));

alter policy "Client organizers delete event attendees" on public."event_attendees" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text]))))));

alter policy "Client organizers update event attendees" on public."event_attendees" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])))))) with check ((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_attendees.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_attendees.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])) AND (e.client_id = event_attendees.client_id)))));

alter policy "Admins can read event feedback" on public."event_feedback" using (private.has_backoffice_role(ARRAY['admin'::text]));

alter policy "Admins manage event requests" on public."event_requests" using (private.has_backoffice_role(ARRAY['admin'::text])) with check (private.has_backoffice_role(ARRAY['admin'::text]));

alter policy "Client contacts can create event requests for their client" on public."event_requests" with check (((COALESCE(((auth.jwt() ->> 'is_anonymous'::text))::boolean, false) IS FALSE) AND (status = 'pending'::text) AND (converted_event_id IS NULL) AND (deal_id IS NULL) AND (EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = event_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND ((event_requests.requested_by_contact_id IS NULL) OR (event_requests.requested_by_contact_id = cc.id)))))));

alter policy "Client contacts can view their own event requests" on public."event_requests" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = event_requests.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid))))));

alter policy "Admins manage client contacts" on public."client_contacts" using (private.has_backoffice_role(ARRAY['admin'::text])) with check (private.has_backoffice_role(ARRAY['admin'::text]));

alter policy "Client contacts can read themselves" on public."client_contacts" using ((( SELECT auth.uid() AS uid) = user_id));

alter policy "Client contacts can update their own contact row" on public."client_contacts" using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

alter policy "Admins manage event communications" on public."event_communications" using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = 'admin'::text)))));

alter policy "Client contacts view event communications" on public."event_communications" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id)))));

alter policy "Client organizers cancel scheduled communications" on public."event_communications" using (((status = 'scheduled'::text) AND (EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text]))))))) with check (((status = 'cancelled'::text) AND (EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_communications.event_id)))
  WHERE ((cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])) AND (e.client_id = event_communications.client_id))))));

alter policy "Client organizers schedule event communications" on public."event_communications" with check ((EXISTS ( SELECT 1
   FROM (client_contacts cc
     JOIN events e ON ((e.id = event_communications.event_id)))
  WHERE ((cc.id = event_communications.created_by_contact_id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.client_id = event_communications.client_id) AND (cc.portal_role = ANY (ARRAY['client_admin'::text, 'organizer'::text])) AND (e.client_id = event_communications.client_id) AND (NOT (EXISTS ( SELECT 1
           FROM unnest(event_communications.recipients) recipient(recipient)
          WHERE (NOT (EXISTS ( SELECT 1
                   FROM event_attendees ea
                  WHERE ((ea.event_id = event_communications.event_id) AND (lower(ea.email) = lower(recipient.recipient)))))))))))));

alter policy "Allow admin manage clients" on public."clients" using (private.has_backoffice_role(ARRAY['admin'::text])) with check (private.has_backoffice_role(ARRAY['admin'::text]));

alter policy "Client admins can update their own client" on public."clients" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.portal_role = 'client_admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid)) AND (cc.portal_role = 'client_admin'::text)))));

alter policy "Client contacts can read their client" on public."clients" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = clients.id) AND (cc.user_id = ( SELECT auth.uid() AS uid))))));

alter policy "Client contacts can read their events" on public."events" using ((EXISTS ( SELECT 1
   FROM client_contacts cc
  WHERE ((cc.client_id = events.client_id) AND (cc.user_id = ( SELECT auth.uid() AS uid))))));

CREATE OR REPLACE FUNCTION private.claim_client_portal_contact_impl()
 RETURNS TABLE(outcome text, contact_id uuid, client_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_count integer;
  v_contact public.client_contacts%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select lower(trim(u.email))
  into v_email
  from auth.users u
  where u.id = v_user_id
    and u.email_confirmed_at is not null
    and nullif(trim(u.email), '') is not null;

  if v_email is null then
    raise exception 'A verified email address is required' using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('client_portal_claim:' || v_email, 0));

  select cc.* into v_contact
  from public.client_contacts cc
  where cc.user_id = v_user_id
  order by cc.created_at
  limit 1;
  if v_contact.id is not null then
    return query select 'already_claimed'::text, v_contact.id, v_contact.client_id;
    return;
  end if;

  if exists (
    select 1 from public.client_contacts cc
    where lower(trim(cc.email)) = v_email
      and cc.user_id is not null
      and cc.user_id <> v_user_id
  ) then
    insert into public.portal_access_claim_audit(auth_user_id, normalized_email, outcome)
    values (v_user_id, v_email, 'claimed_by_other');
    return query select 'claimed_by_other'::text, null::uuid, null::uuid;
    return;
  end if;

  select count(*) into v_count
  from public.client_contacts cc
  where lower(trim(cc.email)) = v_email and cc.user_id is null;

  if v_count = 0 then
    insert into public.portal_access_claim_audit(auth_user_id, normalized_email, outcome)
    values (v_user_id, v_email, 'no_match');
    return query select 'no_match'::text, null::uuid, null::uuid;
    return;
  elsif v_count > 1 then
    insert into public.portal_access_claim_audit(
      auth_user_id, normalized_email, outcome, matching_contact_count
    ) values (v_user_id, v_email, 'ambiguous', v_count);
    return query select 'ambiguous'::text, null::uuid, null::uuid;
    return;
  end if;

  update public.client_contacts cc
  set user_id = v_user_id,
      accepted_at = coalesce(cc.accepted_at, now()),
      updated_at = now()
  where lower(trim(cc.email)) = v_email and cc.user_id is null
  returning cc.* into v_contact;

  insert into public.portal_access_claim_audit(
    auth_user_id, normalized_email, outcome, matching_contact_count
  ) values (v_user_id, v_email, 'claimed', 1);
  return query select 'claimed'::text, v_contact.id, v_contact.client_id;
end;
$function$;

CREATE OR REPLACE FUNCTION private.client_portal_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare contact public.client_contacts%rowtype; requests jsonb; payments jsonb:='[]';
begin
 if auth.uid() is null or not private.has_active_auth_session() then raise exception 'Client authentication required' using errcode='42501';end if;
 select * into strict contact from public.client_contacts where user_id=auth.uid();
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'status',r.status,'preferred_date',r.preferred_date,'preferred_time',r.preferred_time,'participants_count',r.participants_count,'duration_hours',r.duration_hours,'event_id',r.converted_event_id,'timezone',h.event_timezone) order by r.created_at desc),'[]') into requests
 from public.event_requests r left join public.commercial_handoffs h on h.event_request_id=r.id
 where r.client_id=contact.client_id and r.status not in ('converted');
 if contact.portal_role in ('client_admin','organizer') then
 with facts as (
 select d.id,d.event_id,coalesce(p.package_name,e.title,'Your event') title,d.outcome,e.status event_status,
   coalesce(q.currency,p.currency,d.currency,'usd') currency,
   case when q.source in ('office_proposal','client_portal_proposal') or q.payment_kind='full_payment' then q.quoted_total_cents::numeric/100 else p.price end total_amount,
   coalesce(paid.amount,0) amount_paid,greatest(coalesce(d.amount_refunded,0),0) amount_refunded,
   coalesce(paid.currency_count,0)>1 or (paid.currency is not null and lower(paid.currency)<>lower(coalesce(q.currency,p.currency,d.currency,'usd'))) currency_mismatch,
   q.status request_status,p.id proposal_id,p.expires_on,coalesce(q.amount_due_now_cents::numeric/100,round(p.price/2,2)) deposit_amount
 from public.deals d left join public.events e on e.id=d.event_id
 left join lateral(select * from public.proposals where deal_id=d.id and status in ('sent','approved','decision_pending','accepted') order by created_at desc,id limit 1)p on true
 left join lateral(select * from public.payment_requests where deal_id=d.id and status not in ('cancelled','expired') order by (status='paid') desc,created_at desc,id limit 1)q on true
 left join lateral(select sum(amount) amount,count(distinct lower(currency)) currency_count,min(lower(currency)) currency from public.deal_payments where deal_id=d.id)paid on true
 where d.client_id=contact.client_id
 ), labeled as (
 select *,case when currency_mismatch then 'review_required'
   when amount_refunded>0 then case when amount_refunded>=amount_paid then 'refunded' else 'partially_refunded' end
   when outcome='lost' or event_status='cancelled' then 'cancelled'
   when amount_paid>0 and total_amount is not null and amount_paid>=total_amount then 'paid'
   when amount_paid>0 then 'deposit_received'
   when request_status='paid' then 'processing'
   else 'awaiting_payment' end payment_status from facts
 ), deal_rows as (
 select jsonb_build_object('id',id,'deal_id',id,'event_id',event_id,'title',title,'currency',currency,'total_amount',case when currency_mismatch then null else total_amount end,
 'amount_paid',case when currency_mismatch then null else amount_paid end,'amount_refunded',amount_refunded,
 'remaining_amount',case when total_amount is not null and amount_refunded=0 and not currency_mismatch then greatest(total_amount-amount_paid,0) end,
 'status',payment_status,'proposal_id',proposal_id,'can_pay_deposit',payment_status='awaiting_payment' and proposal_id is not null and (expires_on is null or expires_on>=current_date),
 'deposit_amount',case when payment_status='awaiting_payment' then deposit_amount end) value from labeled
 ), direct_rows as (
 select jsonb_build_object('id',c.id,'deal_id',null,'event_id',c.event_id,'title',coalesce(e.title,'Event payment'),'currency',s.currency,
 'total_amount',case when s.payment_kind='full_payment' then s.amount_total::numeric/100 end,
 'amount_paid',s.amount_total::numeric/100,'amount_refunded',coalesce(refunds.amount,0)::numeric/100,
 'remaining_amount',case when s.payment_kind='full_payment' and coalesce(refunds.amount,0)=0 then 0 end,
 'status',case when coalesce(refunds.amount,0)>0 then case when refunds.amount>=s.amount_total then 'refunded' else 'partially_refunded' end when s.payment_kind='full_payment' then 'paid' else 'deposit_received' end,
 'proposal_id',null,'can_pay_deposit',false,'deposit_amount',null) value
 from public.client_conversions c join public.stripe_events s on s.id=c.stripe_event_id left join public.events e on e.id=c.event_id
 left join lateral(select sum(amount_cents) amount from public.refunds where stripe_payment_intent_id=s.stripe_payment_intent_id and status='succeeded')refunds on true
 where c.client_id=contact.client_id and c.deal_id is null and s.payment_status='paid'
 and not exists(select 1 from public.deal_payments dp join public.deals d on d.id=dp.deal_id where dp.stripe_event_id=s.id and d.client_id=contact.client_id)
 ) select coalesce(jsonb_agg(value),'[]') into payments from (select value from deal_rows union all select value from direct_rows) all_payments;
 end if;
 return jsonb_build_object('client_id',contact.client_id,'requests',requests,'payments',payments,'can_view_payments',contact.portal_role in ('client_admin','organizer'));
exception when no_data_found then raise exception 'Client portal access required' using errcode='42501'; when too_many_rows then raise exception 'Client portal account requires review' using errcode='42501';
end $function$;

CREATE OR REPLACE FUNCTION private.get_client_portal_proposals()
 RETURNS TABLE(id uuid, deal_id uuid, package_name text, price numeric, currency text, expires_on date, status text, subject text, body_text text, deposit_url text, created_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.deal_id, p.package_name, p.price, p.currency, p.expires_on,
         p.status, p.subject, p.body_text, p.deposit_url, p.created_at
  from public.client_contacts cc
  join public.deals d on d.client_id = cc.client_id
  join public.proposals p on p.deal_id = d.id
  where cc.user_id = auth.uid()
    and cc.portal_role in ('client_admin','organizer')
    and p.status in ('sent','approved','decision_pending')
  order by p.created_at desc
$function$;

CREATE OR REPLACE FUNCTION private.resolve_booking_change_request(p_request_id uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  change_request public.booking_change_requests%rowtype;
  event_row public.events%rowtype;
  new_start timestamptz;
begin
  if p_decision not in ('approved', 'declined') then
    raise exception 'Decision must be approved or declined' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.users
    where id = (select auth.uid()) and role = 'admin' and active
  ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select * into change_request
  from public.booking_change_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Booking change request not found' using errcode = 'P0002';
  end if;
  if change_request.status <> 'pending' then
    raise exception 'Booking change request has already been resolved' using errcode = 'P0001';
  end if;

  select * into event_row
  from public.events
  where id = change_request.event_id
  for update;

  if not found then
    raise exception 'Event not found' using errcode = 'P0002';
  end if;

  if p_decision = 'approved' then
    if event_row.client_id is distinct from change_request.client_id then
      raise exception 'Event and request must belong to the same client' using errcode='42501';
    end if;
    if event_row.archived_at is not null or event_row.status in ('completed','cancelled') then
      raise exception 'Closed events cannot be changed' using errcode='22023';
    end if;
  end if;

  if p_decision = 'approved' and change_request.request_type = 'cancellation' then
    update public.events
    set status = 'cancelled'::public.event_status,
        updated_at = now()
    where id = event_row.id;
  elsif p_decision = 'approved' and change_request.request_type = 'reschedule' then
    if change_request.proposed_date is null or change_request.proposed_time is null then
      raise exception 'Reschedule request is missing its proposed date or time' using errcode = '22023';
    end if;
    if not exists (
      select 1 from pg_catalog.pg_timezone_names
      where name = coalesce(change_request.proposed_timezone, 'UTC')
    ) then
      raise exception 'Reschedule request has an invalid timezone' using errcode = '22023';
    end if;

    new_start := make_timestamptz(
      extract(year from change_request.proposed_date)::int,
      extract(month from change_request.proposed_date)::int,
      extract(day from change_request.proposed_date)::int,
      split_part(change_request.proposed_time, ':', 1)::int,
      split_part(change_request.proposed_time, ':', 2)::int,
      0,
      coalesce(change_request.proposed_timezone, 'UTC')
    );

    if new_start <= now() then raise exception 'Choose a future date and time' using errcode='22023';end if;

    update public.events
    set scheduled_start_time = new_start,
        updated_at = now()
    where id = event_row.id;
  end if;

  update public.booking_change_requests
  set status = p_decision,
      resolved_at = now(),
      resolved_by = (select auth.uid()),
      updated_at = now()
  where id = change_request.id;

  return jsonb_build_object(
    'request_id', change_request.id,
    'event_id', change_request.event_id,
    'status', p_decision,
    'request_type', change_request.request_type,
    'scheduled_start_time', case
      when p_decision = 'approved' and change_request.request_type = 'reschedule' then new_start
      else event_row.scheduled_start_time
    end,
    'event_status', case
      when p_decision = 'approved' and change_request.request_type = 'cancellation' then 'cancelled'
      else event_row.status::text
    end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_client_recommendation_templates(p_limit integer DEFAULT 100)
 RETURNS TABLE(id uuid, name text, description text, category text, game_type_id text, thumbnail_url text, estimated_time_minutes integer, is_published boolean, deleted_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_backoffice_role(array['admin'])
     and not exists (
       select 1 from public.client_contacts cc
       where cc.user_id = (select auth.uid())
     ) then
    raise exception using errcode = '42501', message = 'Client contact access required';
  end if;

  return query
  select gt.id, gt.name, gt.description, gt.category, gt.game_type_id,
         gt.thumbnail_url, gt.estimated_time_minutes, gt.is_published,
         gt.deleted_at, gt.created_at, gt.updated_at
  from public.game_templates gt
  where gt.is_published is true
    and gt.deleted_at is null
    and gt.game_type_id <> 'global_music'
  order by gt.updated_at desc nulls last
  limit least(greatest(coalesce(p_limit, 100), 1), 100);
end;
$function$;

CREATE OR REPLACE FUNCTION public.duplicate_client_event(p_source_event_id uuid, p_title text, p_scheduled_start_time timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_source public.events%rowtype;
  v_contact public.client_contacts%rowtype;
  v_new_event_id uuid;
  v_round record;
  v_new_round_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if nullif(btrim(p_title), '') is null then
    raise exception 'A title is required' using errcode='22023';
  end if;
  if p_scheduled_start_time is null or p_scheduled_start_time <= now() then
    raise exception 'Choose a future event date' using errcode='22023';
  end if;

  select e.* into v_source from public.events e where e.id=p_source_event_id;
  if v_source.id is null then raise exception 'Source event not found' using errcode='P0002'; end if;
  select cc.* into v_contact
  from public.client_contacts cc
  where cc.client_id=v_source.client_id and cc.user_id=(select auth.uid())
    and cc.portal_role in ('client_admin','organizer')
  limit 1;
  if v_contact.id is null then
    raise exception 'Not authorized to duplicate this event' using errcode='42501';
  end if;

  insert into public.events(
    host_id,host_code,status,client_id,title,mode,team_formation_mode,event_type,
    escape_room_type,host_welcome_message,target_completion_time,
    scheduled_start_time,event_timezone,settings,contact_email,code,support_code,
    cohost_code,spectator_code,value,attendee_count,lifecycle_metadata
  ) values (
    null,private.generate_event_code(12),'draft',v_source.client_id,btrim(p_title),
    v_source.mode,v_source.team_formation_mode,v_source.event_type,
    v_source.escape_room_type,v_source.host_welcome_message,
    v_source.target_completion_time,p_scheduled_start_time,v_source.event_timezone,
    coalesce(v_source.settings,'{}'::jsonb),v_source.contact_email,
    private.generate_event_code(10),private.generate_event_code(12),
    private.generate_event_code(12),private.generate_event_code(10),
    v_source.value,v_source.attendee_count,
    jsonb_build_object('duplicated_from_event_id',v_source.id,
      'duplicated_by_contact_id',v_contact.id,'duplicated_at',now(),
      'staffing_reset',true,'runtime_reset',true)
  ) returning id into v_new_event_id;

  for v_round in
    select r.* from public.rounds r where r.event_id=v_source.id
    order by r."order",r.created_at,r.id
  loop
    insert into public.rounds(event_id,template_id,title,type,"order",content,settings,thumbnail_url)
    values(v_new_event_id,v_round.template_id,v_round.title,v_round.type,v_round."order",
      v_round.content,v_round.settings,v_round.thumbnail_url)
    returning id into v_new_round_id;
    insert into public.questions(event_id,round_id,options,order_index,prompt_text,
      correct_answers,media_url,game_metadata)
    select v_new_event_id,v_new_round_id,q.options,q.order_index,q.prompt_text,
      q.correct_answers,q.media_url,q.game_metadata
    from public.questions q where q.event_id=v_source.id and q.round_id=v_round.id;
  end loop;

  insert into public.questions(event_id,round_id,options,order_index,prompt_text,
    correct_answers,media_url,game_metadata)
  select v_new_event_id,null,q.options,q.order_index,q.prompt_text,
    q.correct_answers,q.media_url,q.game_metadata
  from public.questions q where q.event_id=v_source.id and q.round_id is null;

  insert into public.icebreaker_questions(event_id,question_text,order_index,is_active,
    show_on_broadcast,display_type,allow_multiple)
  select v_new_event_id,iq.question_text,iq.order_index,iq.is_active,
    iq.show_on_broadcast,iq.display_type,iq.allow_multiple
  from public.icebreaker_questions iq where iq.event_id=v_source.id;

  insert into public.round_states(event_id,phase,current_question_index,timer_running,game_state,updated_at)
  values(v_new_event_id,'lobby',0,false,'{}'::jsonb,now());
  return v_new_event_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_client_event_recap(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.events; result jsonb; live_result jsonb; standings jsonb;
 participants bigint; responders bigint; graded bigint; correct bigint; badges bigint;
 supported boolean;
begin
 if auth.uid() is null or not exists (
   select 1 from public.events ev join public.client_contacts c on c.client_id=ev.client_id
   where ev.id=p_event and c.user_id=auth.uid()
 ) then raise exception 'Client event access denied' using errcode='42501'; end if;
 select * into strict e from public.events where id=p_event;
 if e.status::text <> 'completed' then
   raise exception 'Completed event required' using errcode='55000';
 end if;
 -- Use the same durable completion reference as Admin closeout. Never rank mutable scores.
 select nullif(rs.game_state->'final_result','null'::jsonb),
   coalesce(nullif(r.final_result,'null'::jsonb),nullif(rs.game_state->'final_result','null'::jsonb))
 into live_result,result from public.events ev
 left join public.round_states rs on rs.event_id=ev.id
 left join private.event_completion_results l on l.event_id=ev.id
 left join private.trivia_completed_runs r on r.event_id=l.event_id and r.result_id=l.result_id
 where ev.id=p_event;
 select count(*) into participants from public.players where event_id=p_event;
 supported:=result->>'game_type'='trivia' and live_result->>'id'=result->>'id';
 if supported then
   select count(distinct s.player_id), count(*) filter(where s.is_correct is not null),
     count(*) filter(where s.is_correct is true)
   into responders,graded,correct from public.submissions s
   where s.event_id=p_event and s.answer_type='standard';
 end if;
 -- Frozen badge totals include orchestrator awards that are not player_badges rows.
 if jsonb_typeof(result#>'{badge_totals,rows}')='array' then
   select coalesce(sum((category.value #>> '{}')::bigint),0) into badges
   from jsonb_array_elements(result#>'{badge_totals,rows}') row
   cross join lateral jsonb_each(row) category
   where category.key in ('lightning','round_mvp','host_favorite','hot_streak','perfect_round','comeback','clutch_finish','photo_finish','team_spirit');
 end if;
 if jsonb_typeof(result->'standings')='array' then
   select coalesce(jsonb_agg(jsonb_build_object('rank',row->'rank','name',row->'name','score',row->'score')
     order by (row->>'rank')::integer,row->>'id'),'[]'::jsonb) into standings
   from jsonb_array_elements(result->'standings') row;
 end if;
 return jsonb_build_object('event_id',e.id,'title',e.title,'participant_count',participants,
   'participation_percentage',case when supported and e.mode='individual' and participants>0
     then round(100.0*responders/participants) end,
   'accuracy_percentage',case when supported and graded>0 then round(100.0*correct/graded) end,
   'badge_count',badges,'standings',standings,'result_id',result->'id');
end $function$;

CREATE OR REPLACE FUNCTION public.get_client_event_feedback_summaries(p_event_ids uuid[])
 RETURNS TABLE(event_id uuid, response_count bigint, average_rating numeric, recommend_percentage integer, favorite_breakdown jsonb, difficulty_breakdown jsonb, repeated_words jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_event_ids IS NULL OR cardinality(p_event_ids) = 0 THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_event_ids) requested(event_id)
    LEFT JOIN public.events e ON e.id = requested.event_id
    LEFT JOIN public.client_contacts cc
      ON cc.client_id = e.client_id AND cc.user_id = (SELECT auth.uid())
    LEFT JOIN public.users u
      ON u.id = (SELECT auth.uid()) AND u.role = 'admin'
    WHERE cc.id IS NULL AND u.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Not authorized to view feedback for one or more events';
  END IF;

  RETURN QUERY
  WITH eligible AS (
    SELECT ef.*
    FROM public.event_feedback ef
    WHERE ef.event_id = ANY(p_event_ids)
  ),
  summary AS (
    SELECT
      ef.event_id,
      count(*) AS response_count,
      round(avg(ef.rating)::numeric, 1) AS average_rating,
      round(
        100.0 * count(*) FILTER (WHERE ef.would_recommend IS TRUE)
        / nullif(count(*) FILTER (WHERE ef.would_recommend IS NOT NULL), 0)
      )::integer AS recommend_percentage
    FROM eligible ef
    GROUP BY ef.event_id
    HAVING count(*) >= 3
  )
  SELECT
    s.event_id,
    s.response_count,
    s.average_rating,
    s.recommend_percentage,
    COALESCE((
      SELECT jsonb_object_agg(counted.label, counted.total ORDER BY counted.label)
      FROM (
        SELECT ef.answers->>'favorite' AS label, count(*) AS total
        FROM eligible ef
        WHERE ef.event_id = s.event_id AND nullif(btrim(ef.answers->>'favorite'), '') IS NOT NULL
        GROUP BY ef.answers->>'favorite'
      ) counted
    ), '{}'::jsonb),
    COALESCE((
      SELECT jsonb_object_agg(counted.label, counted.total ORDER BY counted.label)
      FROM (
        SELECT ef.answers->>'difficulty' AS label, count(*) AS total
        FROM eligible ef
        WHERE ef.event_id = s.event_id AND nullif(btrim(ef.answers->>'difficulty'), '') IS NOT NULL
        GROUP BY ef.answers->>'difficulty'
      ) counted
    ), '{}'::jsonb),
    COALESCE((
      SELECT jsonb_object_agg(counted.label, counted.total ORDER BY counted.total DESC, counted.label)
      FROM (
        SELECT lower(btrim(ef.answers->>'word')) AS label, count(*) AS total
        FROM eligible ef
        WHERE ef.event_id = s.event_id AND nullif(btrim(ef.answers->>'word'), '') IS NOT NULL
        GROUP BY lower(btrim(ef.answers->>'word'))
        HAVING count(*) >= 2
        ORDER BY total DESC, label
        LIMIT 10
      ) counted
    ), '{}'::jsonb)
  FROM summary s;
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_to_experience_proposal(p_proposal_id uuid, p_decision text, p_comment text DEFAULT NULL::text)
 RETURNS event_experience_proposals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_contact public.client_contacts;
  v_proposal public.event_experience_proposals;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_decision NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'Invalid experience proposal decision';
  END IF;

  SELECT cc.* INTO v_contact
  FROM public.client_contacts cc
  JOIN public.events e ON e.client_id = cc.client_id
  JOIN public.event_experience_proposals ep ON ep.event_id = e.id
  WHERE ep.id = p_proposal_id
    AND cc.user_id = (SELECT auth.uid())
    AND cc.portal_role IN ('client_admin', 'organizer')
  LIMIT 1;

  IF v_contact.id IS NULL THEN
    RAISE EXCEPTION 'Not authorized to respond to this proposal';
  END IF;

  IF p_decision = 'changes_requested' AND nullif(btrim(p_comment), '') IS NULL THEN
    RAISE EXCEPTION 'Please describe the requested changes';
  END IF;

  UPDATE public.event_experience_proposals
  SET status = p_decision,
      client_response = nullif(btrim(p_comment), ''),
      responded_by = v_contact.id,
      responded_at = now(),
      updated_at = now()
  WHERE id = p_proposal_id
    AND status = 'pending'
  RETURNING * INTO v_proposal;

  IF v_proposal.id IS NULL THEN
    RAISE EXCEPTION 'This proposal is no longer awaiting a response';
  END IF;

  UPDATE public.events
  SET current_experience_proposal_id = v_proposal.id,
      experience_lineup_locked = (p_decision = 'approved'),
      updated_at = now()
  WHERE id = v_proposal.event_id;

  RETURN v_proposal;
END;
$function$;

drop trigger guard_website_package_identity on public.client_saved_event_packages;

drop trigger guard_website_attendee_identity on public.event_attendees;

drop function private.guard_website_client_row_identity();

drop function private.website_portal_identity_allowed();
