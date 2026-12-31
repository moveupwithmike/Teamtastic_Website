-- Previous inquiries are archived inbound interest. Keep them outside production,
-- test data, research contacts and closed-lost reactivation. No rows move here.
set local lock_timeout = '3s';

alter table public.production_record_classifications
  drop constraint production_record_classifications_classification_check,
  add constraint production_record_classifications_classification_check
  check (classification in ('production','test_qa','certification','research_seed','unresolved','previous_inquiry'));

alter table public.prospects
  drop constraint prospects_status_check,
  add constraint prospects_status_check check (status in (
    'new','researching','qualified','nurturing','contacted','replied','interested',
    'not_interested','converted','suppressed','disqualified','previous_inquiry'
  ));

alter table public.deals
  drop constraint deals_outcome_check,
  add constraint deals_outcome_check check (outcome in ('open','won','lost','previous_inquiry')),
  drop constraint deals_stage_check,
  add constraint deals_stage_check check (stage in (
    'new_lead','qualified','call_booked','call_completed','proposal_needed','proposal_sent',
    'decision_pending','deposit_paid','event_scheduled','completed','rebooking','closed_lost',
    'cancelled','previous_inquiry'
  )),
  add constraint deals_previous_inquiry_check check (
    (stage = 'previous_inquiry') = (outcome = 'previous_inquiry')
    and (outcome <> 'previous_inquiry' or (
      won_at is null and lost_at is null and next_action is null and next_action_due_at is null
    ))
  );
