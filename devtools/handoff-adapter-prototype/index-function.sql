CREATE OR REPLACE FUNCTION private.normalize_company_name(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when p_name is null then null else
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(btrim(coalesce(p_name, ''))),
          '[^a-zA-Z0-9]+', ' ', 'g'),
          '\s+', ' ', 'g'),
      '^ | $', '', 'g')
  end
$function$
;
