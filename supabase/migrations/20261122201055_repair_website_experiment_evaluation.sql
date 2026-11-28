-- Website experiment evaluation: backend helper access and production-only samples.
CREATE OR REPLACE FUNCTION public.evaluate_growth_experiment(p_experiment_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  e public.growth_experiments%rowtype; cn integer:=0; cs integer:=0; vn integer:=0; vs integer:=0;
  cr numeric; vr numeric; pooled numeric; se numeric; z numeric; evidence numeric:=0; rec text:='collect_data'; new_status text; old_rec text; result jsonb;
begin
  select * into e from public.growth_experiments where id=p_experiment_id for update;
  if e.id is null then raise exception 'Experiment not found'; end if;
  if e.status not in ('running','ready_review') then
    return jsonb_build_object('experiment_id',e.id,'status',e.status,'recommendation',e.recommendation,'refreshed',false);
  end if;

  if e.primary_metric='visitor_to_lead_rate' then
    with tagged as (
      select session_id,submission_id,event_name,automation.experiment_arm(properties,utm_content,e.id) arm
      from public.funnel_events
      where landing_page=e.target_page and occurred_at>=e.started_at
        and coalesce(utm_source,'direct')=e.utm_source and coalesce(utm_campaign,'unattributed')=e.utm_campaign
        and coalesce(properties->>'synthetic_test','false')<>'true'
    )
    select count(distinct session_id) filter(where arm='control'),count(distinct submission_id) filter(where arm='control' and event_name='lead_captured'),
           count(distinct session_id) filter(where arm='variant'),count(distinct submission_id) filter(where arm='variant' and event_name='lead_captured')
    into cn,cs,vn,vs from tagged;
  else
    with tagged as (
      select l.id,automation.experiment_arm(coalesce(l.context,'{}'::jsonb),l.utm_content,e.id) arm,
        bool_or(case when e.primary_metric='qualified_lead_rate'
          then coalesce(l.lead_score,0)>=60 or (d.stage is not null and d.stage<>'new_lead')
          else d.outcome='won' or d.stage in ('deposit_paid','event_scheduled','completed','rebooking') end) success
      from public.leads l left join public.deals d on d.prospect_id=l.prospect_id
      where coalesce(nullif(l.landing_page,''),'Direct / unknown')=e.target_page and l.created_at>=e.started_at
        and coalesce(nullif(l.utm_source,''),'direct')=e.utm_source and coalesce(nullif(l.utm_campaign,''),'unattributed')=e.utm_campaign
        and coalesce(l.context->>'synthetic_test','false')<>'true'
        and exists(select 1 from public.production_record_classification_status c
          where c.record_type='lead' and c.record_id=l.id and c.classification='production')
      group by l.id,l.context,l.utm_content
    )
    select count(*) filter(where arm='control'),count(*) filter(where arm='control' and success),
           count(*) filter(where arm='variant'),count(*) filter(where arm='variant' and success)
    into cn,cs,vn,vs from tagged;
  end if;

  cr:=cs::numeric/nullif(cn,0); vr:=vs::numeric/nullif(vn,0);
  if cn>0 and vn>0 then
    pooled:=(cs+vs)::numeric/(cn+vn);
    se:=sqrt(greatest(0,pooled*(1-pooled)*(1::numeric/cn+1::numeric/vn)));
    if se>0 then
      z:=abs(vr-cr)/se;
      evidence:=least(0.999999,greatest(0,1-exp(-0.717*z-0.416*z*z)));
    elsif cr<>vr then evidence:=0.999999; end if;
  end if;

  if cn<e.minimum_sample_per_variant or vn<e.minimum_sample_per_variant then rec:='collect_data';
  elsif evidence<e.evidence_threshold then rec:='continue';
  elsif vr>cr then rec:='adopt';
  else rec:='stop'; end if;
  new_status:=case when e.status='running' and now()>=e.review_due_at and cn>=e.minimum_sample_per_variant and vn>=e.minimum_sample_per_variant then 'ready_review' else e.status end;
  old_rec:=e.recommendation;

  update public.growth_experiments set control_sample_size=cn,control_successes=cs,control_rate=cr,
    variant_sample_size=vn,variant_successes=vs,variant_rate=vr,absolute_lift=vr-cr,
    relative_lift=case when cr>0 then (vr-cr)/cr else null end,evidence_score=evidence,
    latest_sample_size=cn+vn,latest_value=vr,recommendation=rec,status=new_status
  where id=e.id;
  result:=jsonb_build_object('experiment_id',e.id,'status',new_status,'control',jsonb_build_object('sample',cn,'successes',cs,'rate',cr),
    'variant',jsonb_build_object('sample',vn,'successes',vs,'rate',vr),'absolute_lift',vr-cr,'relative_lift',case when cr>0 then (vr-cr)/cr else null end,
    'evidence_score',evidence,'evidence_threshold',e.evidence_threshold,'recommendation',rec);
  if new_status<>e.status or rec<>old_rec then
    insert into public.growth_experiment_history(experiment_id,event_type,from_status,to_status,snapshot,note)
    values(e.id,case when new_status='ready_review' and e.status<>'ready_review' then 'ready_review' else 'metrics_refreshed' end,e.status,new_status,result,'Automated evidence evaluation');
  end if;
  return result;
end;$function$;

revoke all on function automation.experiment_arm(jsonb,text,uuid), public.evaluate_growth_experiment(uuid) from public, anon, authenticated;
grant execute on function automation.experiment_arm(jsonb,text,uuid), public.evaluate_growth_experiment(uuid) to service_role;

