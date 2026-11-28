-- Labelled QA client only. All changes in this verification are rolled back.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','d4bfd73d-7a6a-47d6-a450-0733844e5965',true);
select set_config('request.jwt.claims','{"sub":"d4bfd73d-7a6a-47d6-a450-0733844e5965","role":"authenticated"}',true);
do $$
declare p public.event_experience_proposals;
begin
  assert (select count(*)=1 from public.event_experience_proposals where id='f0001126-6100-4000-8000-000000000001'), 'own proposal must be readable';
  begin
    perform public.respond_to_experience_proposal('f0001126-6100-4000-8000-000000000001','changes_requested','  ');
    raise exception 'blank request unexpectedly accepted';
  exception when others then
    if sqlerrm <> 'Please describe the requested changes' then raise; end if;
  end;
  begin
    perform public.respond_to_experience_proposal('f0001126-6100-4000-8000-000000000001','invalid',null);
    raise exception 'invalid decision unexpectedly accepted';
  exception when others then
    if sqlerrm <> 'Invalid experience proposal decision' then raise; end if;
  end;
  p := public.respond_to_experience_proposal('f0001126-6100-4000-8000-000000000001','changes_requested','  Please put QA Team Challenge first.  ');
  assert p.status='changes_requested' and p.client_response='Please put QA Team Challenge first.';
  assert p.responded_by='612b8972-6e4f-4d15-8b71-459c91b9a389' and p.responded_at is not null;
  assert (select not experience_lineup_locked from public.events where id=p.event_id);
  begin
    perform public.respond_to_experience_proposal(p.id,'approved',null);
    raise exception 'repeat response unexpectedly accepted';
  exception when others then
    if sqlerrm <> 'This proposal is no longer awaiting a response' then raise; end if;
  end;
end $$;
reset role;
insert into public.event_experience_proposals(id,event_id,version,lineup,admin_notes)
values('f0001126-6100-4000-8000-000000000002','f0001126-6000-4000-8000-000000000001',2,
'[{"round_id":"f0001126-6200-4000-8000-000000000002","order":1,"title":"QA Team Challenge"}]','Revised QA plan');
update public.events set current_experience_proposal_id='f0001126-6100-4000-8000-000000000002'
where id='f0001126-6000-4000-8000-000000000001';
set local role authenticated;
do $$
declare p public.event_experience_proposals;
begin
  p:=public.respond_to_experience_proposal('f0001126-6100-4000-8000-000000000002','approved',null);
  assert p.status='approved' and p.client_response is null;
  assert (select experience_lineup_locked and current_experience_proposal_id=p.id from public.events where id=p.event_id);
end $$;
reset role;
update public.client_contacts set portal_role='viewer' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
set local role authenticated;
do $$
declare n integer;
begin
  begin
    perform public.respond_to_experience_proposal('f0001126-6100-4000-8000-000000000002','approved',null);
    raise exception 'viewer response unexpectedly accepted';
  exception when others then
    if sqlerrm <> 'Not authorized to respond to this proposal' then raise; end if;
  end;
  update public.clients set branding_config='{"primary_color":"#112233"}' where id='e774783d-1f4b-4205-a41a-2879faa63cfe';
  get diagnostics n=row_count; assert n=0,'viewer branding update must be denied';
  begin
    insert into storage.objects(bucket_id,name,metadata) values('client-branding','e774783d-1f4b-4205-a41a-2879faa63cfe/eddy-qa-acl-viewer.png','{"mimetype":"image/png","size":68}');
    raise exception 'viewer upload metadata unexpectedly accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.client_contacts set portal_role='client_admin' where id='612b8972-6e4f-4d15-8b71-459c91b9a389';
set local role authenticated;
do $$
declare n integer; c public.clients;
begin
  update public.clients set branding_config='{"primary_color":"#112233","welcome_message":"EDDY QA Welcome"}',logo_url=null
  where id='e774783d-1f4b-4205-a41a-2879faa63cfe' returning * into c;
  assert c.branding_config->>'primary_color'='#112233';
  assert not c.custom_branding_enabled,'saving must not activate branding';
  update public.clients set branding_config='{"primary_color":"#445566","welcome_message":"EDDY QA Replacement"}'
  where id='e774783d-1f4b-4205-a41a-2879faa63cfe' returning * into c;
  assert c.branding_config->>'welcome_message'='EDDY QA Replacement';
  update public.clients set branding_config='{"primary_color":"#112233"}' where id='f1920b44-52ca-49e5-aa1f-8e3b608065b1';
  get diagnostics n=row_count; assert n=0,'foreign branding update must be denied';
  insert into storage.objects(bucket_id,name,metadata) values('client-branding','e774783d-1f4b-4205-a41a-2879faa63cfe/eddy-qa-acl-own.png','{"mimetype":"image/png","size":68}');
  begin
    insert into storage.objects(bucket_id,name,metadata) values('client-branding','f1920b44-52ca-49e5-aa1f-8e3b608065b1/eddy-qa-acl-foreign.png','{"mimetype":"image/png","size":68}');
    raise exception 'foreign upload metadata unexpectedly accepted';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','f0001126-6300-4000-8000-000000000099',true);
select set_config('request.jwt.claims','{"sub":"f0001126-6300-4000-8000-000000000099","role":"authenticated"}',true);
do $$
begin
  assert (select count(*)=0 from public.event_experience_proposals where event_id='f0001126-6000-4000-8000-000000000001'),'outsider must not read proposals';
  begin
    perform public.respond_to_experience_proposal('f0001126-6100-4000-8000-000000000002','approved',null);
    raise exception 'outsider response unexpectedly accepted';
  exception when others then
    if sqlerrm <> 'Not authorized to respond to this proposal' then raise; end if;
  end;
end $$;
reset role;
select jsonb_build_object('status','passed','approval_change_request',true,'approval_revised_version',true,'approval_locked',true,'blank_rejected',true,'repeat_rejected',true,'viewer_denied',true,'outsider_denied',true,'branding_saved_replaced',true,'branding_activation_stays_off',true,'branding_foreign_denied',true,'storage_metadata_acl',true,'actual_storage_bytes_tested',false,'rollback_only',true) as checks;
rollback;
