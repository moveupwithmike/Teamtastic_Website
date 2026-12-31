-- Temporarily disable this one server-only gate. The edge checks it before
-- OAuth or Ads access. Leave grants, reporting, quotas and the writer intact.
create or replace function public.claim_eddy_keyword_report() returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return jsonb_build_object('status','paused');
end;
$$;
