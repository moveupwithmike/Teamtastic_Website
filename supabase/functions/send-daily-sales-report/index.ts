import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {authorizeWebhook,serviceClient,errorText} from "../_shared/runtime.ts";
import {sendViaResend} from "../_shared/email.ts";
const escapeHtml=(v:unknown)=>String(v??"").replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
Deno.serve(async request=>{
  const unauthorized=await authorizeWebhook(request,"DAILY_REPORT_WEBHOOK_SECRET");if(unauthorized)return unauthorized;
  const db=serviceClient();
  try{
    const config=await db.from("system_config").select("master_enabled,daily_report_enabled,daily_report_recipient,prospecting_enabled").eq("id",true).single();
    if(config.error)throw config.error;
    if(!config.data.master_enabled||!config.data.daily_report_enabled)return Response.json({sent:false,skipped:true});
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const previous=await db.from('daily_reports').select('status').eq('report_date',date).maybeSingle();if(previous.error)throw previous.error;
    if(previous.data?.status==='sent')return Response.json({sent:false,reason:'already_sent'});
    const [queue,mailboxes]=await Promise.all([db.rpc('get_daily_action_queue'),db.from('mailbox_sync_state').select('mailbox,status,last_synced_at,last_error')]);
    if(queue.error||mailboxes.error)throw queue.error||mailboxes.error;
    if(!Array.isArray(queue.data))throw new Error('Action queue is unavailable');
    const recipient=config.data.daily_report_recipient||Deno.env.get('INTERNAL_NOTIFICATION_EMAIL');if(!recipient)throw new Error('Report recipient missing');
    const html=`<h1>Your Teamtastic action queue</h1><p>Outbound prospecting: ${config.data.prospecting_enabled?'enabled':'off'}.</p><p>${escapeHtml(JSON.stringify(mailboxes.data||[]))}</p><ol>${queue.data.map((item:Record<string,unknown>)=>`<li><strong>${escapeHtml(item.title)}</strong> — ${escapeHtml(item.priority)}; due ${escapeHtml(item.due_at)}. ${escapeHtml(item.description)}</li>`).join('')}</ol><p><a href="https://www.teamtastic.events/office">Open your action queue</a></p>`;
    const saved=await db.from('daily_reports').upsert({report_date:date,status:'draft',recipient,subject:`Teamtastic action queue — ${date}`,body_html:html,summary:{open_actions:queue.data.length,mailboxes:mailboxes.data,prospecting_enabled:config.data.prospecting_enabled}},{onConflict:'report_date'});if(saved.error)throw saved.error;
    const result=await sendViaResend(db,{messageType:'internal_notification',recipient,to:recipient,from:Deno.env.get('RESEND_FROM_EMAIL'),subject:`Teamtastic action queue — ${date}`,html,idempotencyKey:`daily-sales-report/${date}`});
    const recorded=await db.from('daily_reports').update({status:result.sent?'sent':'failed',provider_message_id:result.providerMessageId,last_error:result.reason,sent_at:result.sent?new Date().toISOString():null}).eq('report_date',date);if(recorded.error)throw recorded.error;
    return Response.json({sent:result.sent,report_date:date},{status:result.sent?200:503});
  }catch(error){await db.from('agent_log').insert({agent_name:'daily-sales-report',action:'send_action_queue',outcome:'failed',error:errorText(error).slice(0,1000)});return Response.json({error:'action_queue_report_failed'},{status:503});}
});
