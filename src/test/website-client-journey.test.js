// @vitest-environment node
import {afterEach,it,expect,vi} from 'vitest';
import {writeFileSync} from 'node:fs';
import {createSupabaseAdminMock} from './supabase-admin-mock';
const mocks=vi.hoisted(()=>({db:null,send:vi.fn(),calendar:vi.fn(),zoom:vi.fn(),create:vi.fn(),retrieve:vi.fn(),event:null}));
vi.mock('@/lib/server/supabase-admin',()=>({getSupabaseAdmin:()=>mocks.db}));
vi.mock('@/lib/server/office-auth',()=>({requireOfficeUser:async()=>({email:'eddy-qa@example.invalid'})}));
vi.mock('@/lib/server/posthog',()=>({captureServerEvent:async()=>{}}));
vi.mock('@/lib/server/turnstile',()=>({verifyTurnstile:async()=>true}));
vi.mock('@/lib/server/email',()=>({sendViaResend:(...a)=>mocks.send(...a)}));
vi.mock('@/lib/server/google-calendar',()=>({createCalendarEvent:(...a)=>mocks.calendar(...a),deleteCalendarEvent:vi.fn()}));
vi.mock('@/lib/server/zoom',()=>({createZoomMeeting:(...a)=>mocks.zoom(...a),cancelZoomMeeting:vi.fn()}));
vi.mock('@/lib/server/booking-calendar',()=>({bookingCalendarIsFree:async()=>true}));
vi.mock('next/navigation',()=>({redirect:path=>{throw Error('REDIRECT:'+path);}}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));
vi.mock('stripe',()=>({default:vi.fn().mockImplementation(function(){return {checkout:{sessions:{create:(...a)=>mocks.create(...a),retrieve:(...a)=>mocks.retrieve(...a)}},webhooks:{constructEvent:()=>mocks.event}};})}));
const original={...process.env};
afterEach(()=>{process.env={...original};vi.unstubAllGlobals();});
const ids={lead:'f0001127-7700-4000-8000-000000000001',submission:'f0001127-7700-4000-8000-000000000002',prospect:'f0001127-7700-4000-8000-000000000003',deal:'f0001127-7700-4000-8000-000000000004',proposal:'f0001127-7700-4000-8000-000000000005',payment:'f0001127-7700-4000-8000-000000000006',booking:'f0001127-7700-4000-8000-000000000007',receipt:'f0001127-7700-4000-8000-000000000008'};
const form=entries=>({get:key=>entries[key]??null});
const req=(path,body)=>new Request('https://www.teamtastic.events'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
it('carries one inquiry through appointment, approved proposal, simulated checkout and the test-mode handoff boundary',async()=>{
 vi.stubGlobal('fetch',vi.fn(()=>{throw Error('Unexpected network request: providers must stay simulated');}));
 Object.assign(process.env,{STRIPE_SECRET_KEY:'sk_test_combined_fixture',STRIPE_WEBHOOK_SECRET:'whsec_qa',RESEND_API_KEY:'qa-only',RESEND_FROM_EMAIL:'qa@example.invalid',NEXT_PUBLIC_SITE_URL:'https://www.teamtastic.events'});
 /** @type {any} */ let lead;
 /** @type {any} */ let booking;
 /** @type {any} */ let proposal;
 /** @type {any} */ let payment;
 let holdClaimed=false;const rpcs=[];
 const deal={id:ids.deal,prospect_id:ids.prospect,prospects:{email:'accendollc+eddy-client-1126@gmail.com',full_name:'EDDY QA Journey'}};
 const table=(read,onInsert,onUpdate)=>({calls})=>{const insert=calls.find(c=>c.method==='insert'),update=calls.find(c=>c.method==='update');return insert?onInsert?.(insert.args[0])||{data:{id:'qa'},error:null}:update?onUpdate?.(update.args[0])||{data:{id:'qa'},error:null}:{data:read(),error:null};};
 mocks.db=createSupabaseAdminMock({tables:{
  leads:table(()=>lead,row=>{lead={...row,id:ids.lead,prospect_id:ids.prospect};return {data:null,error:null};}),
  eddy_pending_call_outcomes:table(()=>booking?.status==='confirmed'?{id:booking.id}:null),
  bookings:table(()=>booking,null,patch=>{booking={...booking,...patch};return {data:booking,error:null};}),
  booking_types:{data:{name:'QA sales appointment',zoom_enabled:true,duration_minutes:15},error:null},booking_settings:{data:{owner_timezone:'America/New_York',google_calendar_id:'qa-calendar'},error:null},
  deals:{data:deal,error:null},event_capacity_holds:{data:{id:'qa-hold'},error:null},
  proposals:table(()=>proposal,row=>{proposal={...row,id:ids.proposal,status:'draft'};return {data:{id:ids.proposal},error:null};},patch=>{proposal={...proposal,...patch};return {data:{id:ids.proposal},error:null};}),
  payment_requests:table(()=>payment?{...payment,proposals:proposal}:null,row=>{payment={...row,id:ids.payment};return {data:{id:ids.payment},error:null};},patch=>{payment={...payment,...patch};return {data:{id:ids.payment},error:null};}),
  stripe_events:{data:{id:ids.receipt,lifecycle_attempts:0},error:null}
 },rpc:{
  hold_booking_slot:args=>{if(holdClaimed)return {data:{held:false,reason:'request_already_used'},error:null};holdClaimed=true;booking={id:ids.booking,name:args.p_name,email:args.p_email,prospect_id:ids.prospect,visitor_timezone:args.p_visitor_timezone,starts_at:args.p_starts_at,ends_at:new Date(Date.parse(args.p_starts_at)+900000).toISOString(),status:'held'};return {data:{held:true,booking_id:ids.booking},error:null};},
  apply_post_call_outcome:args=>{rpcs.push(['post_call',args]);return {data:{updated:true},error:null};},
  finalize_proposal_send:args=>{proposal={...proposal,status:'sent',provider_message_id:args.p_provider_message_id};return {data:{finalized:true},error:null};},
  reconcile_checkout_payment:args=>{rpcs.push(['payment',args]);return {data:{eligible:false,payment:{id:ids.receipt,lead_id:ids.lead,payment_status:'paid',livemode:false,amount_total:args.p_amount_total,currency:args.p_currency,product_key:args.p_product_key}},error:null};}
 }});
 mocks.send.mockResolvedValue({reserved:true,sent:true,providerMessageId:'qa-simulated-email'});mocks.zoom.mockResolvedValue({meetingId:'qa-zoom',joinUrl:'https://example.invalid/no-meeting'});mocks.calendar.mockResolvedValue({eventId:'qa-calendar-event'});
 const inquiry={submissionId:ids.submission,source:'event_quiz',name:'EDDY QA Journey',email:deal.prospects.email,company:'EDDY QA Combined Journey',teamSize:'24',vibe:'social',preferredEventDate:'2030-12-17',timeZone:'America/Los_Angeles',preferredTime:'afternoon',occasion:'EDDY QA only',turnstileToken:'qa'};
 const {POST:capture}=await import('@/app/api/leads/route');expect((await capture(req('/api/leads',inquiry))).status).toBe(200);expect((await (await capture(req('/api/leads',inquiry))).json()).duplicate).toBe(true);
 expect(lead).toMatchObject({preferred_time:'afternoon',event_timezone:'America/Los_Angeles',preferred_event_date:'2030-12-17'});
 const appointment={name:inquiry.name,email:inquiry.email,company:inquiry.company,visitorTimezone:inquiry.timeZone,startsAt:'2030-12-01T18:00:00Z',submissionId:ids.submission,turnstileToken:'qa'};
 const {POST:book}=await import('@/app/api/bookings/confirm/route');const b=await book(req('/api/bookings/confirm',appointment));expect(b.status).toBe(200);expect(booking.status).toBe('confirmed');expect((await book(req('/api/bookings/confirm',appointment))).status).toBe(409);expect(mocks.calendar).toHaveBeenCalledTimes(1);
 const {recordCallOutcome,createProposal,approveAndSendProposal}=await import('@/lib/server/office/proposals');
 await expect(recordCallOutcome(form({booking_id:ids.booking,outcome:'qualified',budget:'1000',package_name:'EDDY QA package'}))).rejects.toThrow('success=outcome_saved');
 await expect(createProposal(form({deal_id:ids.deal,package_name:'EDDY QA package',price:'1000',expires_on:'2099-12-01'}))).rejects.toThrow('success=proposal_drafted');
 expect(payment).toMatchObject({proposal_id:ids.proposal,deal_id:ids.deal,amount_due_now_cents:100000,quoted_total_cents:100000,payment_kind:'full_payment'});
 await expect(approveAndSendProposal(form({id:ids.proposal,subject:proposal.subject,body_text:proposal.body_text}))).rejects.toThrow('success=proposal_sent');
 const token=new URL(proposal.deposit_url).searchParams.get('token');const {GET:checkout}=await import('@/app/api/stripe/proposal-checkout/route');
 mocks.create.mockResolvedValue({id:'cs_test_combined_journey',url:'https://checkout.stripe.com/qa'});mocks.retrieve.mockResolvedValue({status:'open',url:'https://checkout.stripe.com/qa'});
 expect((await checkout(new Request(proposal.deposit_url))).status).toBe(303);expect(payment.stripe_checkout_session_id).toBe('cs_test_combined_journey');expect((await checkout(new Request(proposal.deposit_url))).status).toBe(303);expect(mocks.create).toHaveBeenCalledTimes(1);expect(token).toBeTruthy();
 const checkoutArgs=mocks.create.mock.calls[0][0];expect(checkoutArgs.line_items[0].price_data.unit_amount).toBe(payment.quoted_total_cents);
 mocks.event={id:'evt_qa_combined_journey',livemode:false,type:'checkout.session.completed',created:Math.floor(Date.now()/1000),data:{object:{id:payment.stripe_checkout_session_id,mode:'payment',amount_total:100000,currency:'usd',payment_status:'paid',payment_intent:'pi_test_combined_journey',customer_details:{email:inquiry.email},metadata:checkoutArgs.metadata}}};
 const {POST:webhook}=await import('@/app/api/stripe/webhook/route');expect((await webhook(req('/api/stripe/webhook',{}))).status).toBe(200);expect(rpcs.find(([type])=>type==='payment')[1]).toMatchObject({p_payment_request_id:ids.payment,p_amount_total:100000,p_livemode:false});expect(mocks.db.rpc.mock.calls.some(([name])=>name==='process_paid_conversion')).toBe(false);
 expect(globalThis.fetch).not.toHaveBeenCalled();
 if(process.env.EDDY_JOURNEY_FIXTURE_OUT)writeFileSync(process.env.EDDY_JOURNEY_FIXTURE_OUT,JSON.stringify({ids,lead,booking,proposal,payment,checkout:checkoutArgs,webhook:mocks.event},null,2));
});
