create function pg_temp.sale(age_days integer,kind text default 'verified') returns uuid
language plpgsql as $$
declare
  p uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); e uuid:=gen_random_uuid();
  d uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); addr text:=p::text||'@example.invalid';
  finished timestamptz:=now()-age_days*interval '24 hours';
begin
  insert into prospects(id,status,email,email_normalized,created_at)
    values(p,case when kind='previous' then 'previous_inquiry' else 'qualified' end,addr,addr,finished);
  insert into clients(id,primary_prospect_id) values(c,p);
  if kind<>'missing' then
    insert into client_contacts values(gen_random_uuid(),c,addr,'client_admin',now());
  end if;
  insert into production_record_classification_status(record_type,record_id,classification)
    values('client',c,case when kind='qa' then 'test_qa' else 'production' end),
          ('prospect',p,'production'),('deal',d,'production');
  insert into deals(id,client_id,prospect_id,event_id,stage,outcome,created_at,won_at)
    values(d,c,p,e,case when kind='previous' then 'previous_inquiry' when kind='cancelled' then 'cancelled' else 'event_scheduled' end,
      case when kind='previous' then 'previous_inquiry' else 'won' end,finished,case when kind<>'previous' then finished end);
  if kind='ambiguous' then
    insert into deals(id,event_id,stage,outcome) values(gen_random_uuid(),e,'new_lead','open');
  end if;
  insert into stripe_events(id,livemode,payment_status) values(s,kind<>'testpayment','paid');
  insert into deal_payments(id,deal_id,stripe_event_id,amount,paid_at) values(gen_random_uuid(),d,s,100,finished);
  insert into events(id,status,client_id,completed_at,contact_email)
    values(e,'scheduled',c,finished,case when kind='mismatch' then 'other@example.invalid' else addr end);
  set local role service_role;
  update events set status='completed' where id=e;
  reset role;
  return e;
end $$;
