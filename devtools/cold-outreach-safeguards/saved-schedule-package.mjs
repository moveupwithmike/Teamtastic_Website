// Deterministic local review package; never connects to a database/provider.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export async function savedSchedulePackage(){
 const path='../../supabase/migrations/20261123014159_reliable_marketing_email_history.sql';
 const base=await readFile(new URL(path,import.meta.url),'utf8');
 if(createHash('sha256').update(base).digest('hex')!=='c4665de11e6a96452e195eabe47e0cd8d83108296a4ca33a4489900c9553351d')throw Error('Accepted finalizer source changed; review required');
 const found=base.match(/create function public\.finalize_marketing_email_attempt\(p_attempt_id uuid\)[\s\S]*?end; \$\$;/);if(!found)throw Error('Finalizer extraction failed');
 let fn=found[0].replace('create function','create or replace function');
 const edits=[
  ["  select * into a from public.marketing_email_attempts where id=p_attempt_id for update;",`  perform pg_advisory_xact_lock(hashtextextended('marketing-recipient:'||lower(btrim(x.message->>'to')),0))
  from public.marketing_email_attempts x where x.id=p_attempt_id and x.kind='prospecting';
  select * into a from public.marketing_email_attempts where id=p_attempt_id for update;`],
  ["next_action_at=case when delay is not null then a.accepted_at+make_interval(mins=>delay) else null end where id=e.id;","next_action_at=null where id=e.id;"],
  ["  update public.marketing_email_attempts set status='recorded',last_error=null,updated_at=now() where id=a.id;",`  update public.marketing_email_attempts set status='recorded',last_error=null,updated_at=now() where id=a.id;
  if a.kind='prospecting' and enrollment is not null then
    perform public.try_refresh_cold_outreach_schedule(enrollment,clock_timestamp());
  end if;`],
 ];
 for(const [before,after]of edits){if(fn.split(before).length!==2)throw Error('Finalizer edit anchor drift');fn=fn.replace(before,after);}
 const fragment=await readFile(new URL('./saved-schedule.sql',import.meta.url),'utf8');
 return 'begin;\n'+fragment+'\n'+fn+'\ncommit;\n';
}
