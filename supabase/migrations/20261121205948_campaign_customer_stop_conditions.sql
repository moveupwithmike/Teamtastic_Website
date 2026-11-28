-- Recheck booked/converted/stopped status immediately before reserving cold mail.
do $$ declare def text; begin
 select pg_get_functiondef('public.reserve_email_send(text,text)'::regprocedure) into def;
 def:=replace(def,'    daily_cap:=least(5,daily_cap);',$guard$
    if exists(select 1 from public.prospects p where p.email_normalized=normalized_recipient
      and (p.status in ('converted','suppressed','not_interested','disqualified')
        or exists(select 1 from public.bookings b where b.prospect_id=p.id
          and (b.status in ('confirmed','completed') or (b.status='hold' and b.hold_expires_at>now()))))) then
      return jsonb_build_object('allowed',false,'reason','customer_or_booking_stop');
    end if;
    daily_cap:=least(5,daily_cap);
$guard$);
 execute def;
end $$;
