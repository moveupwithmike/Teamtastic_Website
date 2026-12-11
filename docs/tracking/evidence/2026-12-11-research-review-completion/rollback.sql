-- After reverting the Website runtime; only the newly introduced function.
-- No CASCADE and no existing function/policy/data changes.
drop function if exists public.complete_website_research_review(uuid,timestamptz,text);
