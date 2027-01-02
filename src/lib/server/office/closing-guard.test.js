// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeEach,afterEach,expect,it,vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { approvalEvidence,checkoutEvidence,draftScope,quoteText } from "./closing-guard";
import { capacity } from "./closing-review";
import { approveAndSendProposal,createProposal } from "./proposals";
import { approveAndSendSalesResponse,createSalesResponseDraft } from "./sales-response";
import { GET } from "@/app/api/stripe/proposal-checkout/route";

const mocks=vi.hoisted(()=>({send:vi.fn(),create:vi.fn(),retrieve:vi.fn(),db:null}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/server/supabase-admin",()=>({getSupabaseAdmin:()=>mocks.db}));
vi.mock("@/lib/server/office-auth",()=>({requireOfficeUser:async()=>user}));
vi.mock("@/lib/server/email",()=>({sendViaResend:mocks.send}));
vi.mock("next/navigation",()=>({redirect:path=>{throw Error(path);}}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("stripe",()=>({default:class { checkout={sessions:{create:mocks.create,retrieve:mocks.retrieve}}; }}));
const user={id:"test-owner",email:"owner@example.invalid"};
const asOf="2027-01-12T15:00:00Z";
const id=n=>"11111111-2222-4444-8888-"+String(n).padStart(12,"0");
const revision="2027-01-10T15:00:00Z";
function fixture(overrides={},n=1) {
  const start="2027-02-15T19:00:00Z";
  const base={
    classification:"production",deal:id(n),prospect:id(100),lead:id(200+n),status:"open",
    first:"Alex",company:"Sample Studio",expectedRevision:revision,history:[],payments:[],
    openReply:false,deliveryUncertain:false,identityConflict:false,ambiguous:false,paymentConflict:false,
    event:{id:id(300+n),start,duration:60,zone:"America/New_York"},
    hold:{event:id(300+n),start,duration:60,until:"2027-01-16T15:00:00Z",status:"tentative"},
    offer:{id:id(400+n),revision,versions:1,state:"sent",deal:id(n),expires:"2027-01-20",
      decision:"2027-01-18",packageName:"Sample team game",priceApproved:true,approver:user.email,
      requestValid:true,currency:"usd",totalCents:120000,kind:"deposit",dueCents:30000},
  };
  const row={...base,...overrides};
  for (const key of ["event","hold","offer"]) {
    if(overrides[key]) row[key]={...base[key],...overrides[key]};
  }
  return row;
}
const snapshot=(...items)=>({version:1,asOf,mailboxCurrent:true,expected:items.length,items});
const token="x".repeat(40);
const site="https://example.invalid";
const link=site+"/api/stripe/proposal-checkout?token="+token;
const form=fields=>({get:key=>fields[key]??null});
function setup() {
  const row=fixture({offer:{state:"draft"}});
  const p={id:row.offer.id,deal_id:row.deal,prospect_id:row.prospect,recipient_email:"test@example.invalid",
    status:"draft",package_name:row.offer.packageName,price:1200,currency:"usd",expires_on:row.offer.expires,
    subject:"Your Teamtastic Sample team game proposal",updated_at:revision,deposit_url:link,metadata:{closing_guarded:true},
    body_text:quoteText(row.offer.packageName,capacity(row,Date.now()).when,60,120000,30000,"deposit",row.offer.expires,link)};
  const h={id:id(800),host_id:id(801),starts_at:row.event.start,ends_at:"2027-02-15T20:00:00Z",status:"tentative",expires_at:row.hold.until};
  const r={id:id(900),lead_id:row.lead,proposal_id:p.id,deal_id:p.deal_id,status:"active",currency:"usd",updated_at:revision,
    pricing_version:"v1",amount_due_now_cents:30000,quoted_total_cents:120000,payment_kind:"deposit",
    public_token_hash:createHash("sha256").update(token).digest("hex"),expires_at:row.offer.expires+"T23:59:59.999Z",
    pricing_inputs:{package_name:p.package_name,event_id:row.event.id,host_id:h.host_id,hold_id:h.id,
      duration_minutes:60,event_timezone:row.event.zone,starts_at:row.event.start}};
  const report=snapshot(row),writes=[];
  const table=(data,extra={})=>({calls})=>{
    const mutation=calls.find(c=>["insert","update"].includes(c.method));
    if (mutation) {
      writes.push({mutation,calls});
      Object.assign(data,mutation.args[0]);
      return {data:{id:data.id},error:null};
    }
    return {data:{...data,...extra},error:null};
  };
  const db=createSupabaseAdminMock({tables:{
    proposals:table(p),payment_requests:table(r,{proposals:p}),event_capacity_holds:table(h),
    deals:table({id:row.deal,prospect_id:row.prospect,prospects:{email:p.recipient_email}}),
    leads:table({id:row.lead}),sales_response_drafts:table({id:"old",response_type:"deposit_request"}),
  },rpc:{get_eddy_closing_review:()=>({data:report,error:null}),finalize_proposal_send:{data:{finalized:true},error:null}}});
  mocks.db=db;
  const approve=()=>approvalEvidence(db,user,p,revision,p.subject,p.body_text);
  const send=()=>approveAndSendProposal(form({id:p.id,revision,subject:p.subject,body_text:p.body_text}));
  const bind=async()=>{
    p.metadata.closing_approval=await approve();
    expect(p.metadata.closing_approval).toMatchObject({owner:user.id});
    p.approved_by=user.email;
    p.provider_message_id="fictional";
    row.offer.state=p.status="sent";
  };
  return {row,p,r,h,db,report,writes,approve,send,bind};
}
beforeEach(()=>{
  vi.spyOn(Date,"now").mockReturnValue(Date.parse(asOf));
  vi.stubGlobal("fetch",vi.fn(()=>{throw Error("No network");}));
  vi.stubEnv("EDDY_CLOSING_OWNER_ID",user.id);
  vi.stubEnv("EDDY_CLOSING_GUARDS_ENABLED","true");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL",site);
  vi.stubEnv("RESEND_API_KEY","fixture");
  vi.stubEnv("STRIPE_SECRET_KEY","fixture");
  vi.stubEnv("RESEND_FROM_EMAIL","fixture@example.invalid");
});
afterEach(()=>{
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();
});
it("binds only a fresh, single deal and owner to the Office builder",async()=>{
  const {row,db,writes}=setup();
  row.offer=null;
  const deal={id:row.deal,prospect_id:row.prospect};
  expect(await draftScope(db,user,deal,30)).toBeNull();
  expect(await draftScope(db,{...user,id:"other"},deal,60)).toBeNull();
  expect(await draftScope(db,user,deal,60)).toMatchObject({lead:row.lead,inputs:{event_id:row.event.id}});
  await expect(createProposal(form({deal_id:row.deal,package_name:"Team game",price:"1200",duration_minutes:"60",
    expires_on:"2099-03-01"}))).rejects.toThrow("proposal_drafted");
  expect(writes[0].mutation.args[0].body_text).toContain("Full payment · $1,200.00");
  expect(writes[1].mutation.args[0]).toMatchObject({lead_id:row.lead,pricing_inputs:{host_id:id(801),duration_minutes:60}});
  expect(mocks.send).not.toHaveBeenCalled();
});
it.each([
  ["expired hold",({row})=>row.hold.until=asOf],
  ["missing hold",({row})=>row.hold=null],
  ["different host",({h})=>h.host_id=id(99)],
  ["wrong date",({row})=>row.event.start=asOf],
  ["other lead",({r})=>r.lead_id=id(99)],
  ["other quote",({r})=>r.proposal_id=id(99)],
  ["other recipient",({row})=>row.identityConflict=true],
  ["wrong currency",({r})=>r.currency="eur"],
  ["full price deposit",({r})=>r.amount_due_now_cents=120000],
  ["full payment labelled deposit",({r})=>r.payment_kind="full_payment"],
  ["tampered amount in copy",({p})=>p.body_text=p.body_text.replace("$300","$100")],
  ["payment conflict",({row})=>row.paymentConflict=true],
  ["competing quote",({row})=>row.ambiguous=true],
  ["reply",({row})=>row.openReply=true],
  ["stale revision",({p})=>p.updated_at=asOf],
  ["old snapshot",({report})=>report.asOf=revision],
  ["unconfirmed delivery",({row})=>row.deliveryUncertain=true],
  ["unknown attempts",({p})=>p.send_attempted_at=asOf],
  ["previous receipt",({row})=>row.payments=[{}]],
  ["link substitution",({r})=>r.public_token_hash="changed"],
])("blocks %s before claiming or sending",async(_,change)=>{
  const ctx=setup();change(ctx);
  await expect(ctx.send()).rejects.toThrow("proposal_review_required");
  expect(ctx.writes).toEqual([]);
  expect(mocks.send).not.toHaveBeenCalled();
});
it("uses a conditional claim and cannot retry a timeout after acceptance",async()=>{
  const {writes,send,p}=setup();
  mocks.send.mockResolvedValueOnce({reserved:true,sent:false,providerMessageId:"accepted"});
  await expect(send()).rejects.toThrow("proposal_send_failed");
  expect(writes[0].calls).toContainEqual({method:"eq",args:["updated_at",revision]});
  expect(p.status).toBe("reconcile_required");
  await expect(send()).rejects.toThrow("proposal_not_available");
  expect(mocks.send).toHaveBeenCalledTimes(1);
});
it("checks live terms even after the rollout flag is disabled",async()=>{
  const {p,r,db,bind}=setup();
  await bind();
  expect(await checkoutEvidence(db,p,r)).toBe(true);
  vi.stubEnv("EDDY_CLOSING_GUARDS_ENABLED","false");
  p.recipient_email="another@example.invalid";
  expect((await GET(new Request(link))).status).toBe(409);
  expect(mocks.create).not.toHaveBeenCalled();
});
it("checks the amount, scope and receiver of an existing session",async()=>{
  const {r,bind}=setup();await bind();
  r.stripe_checkout_session_id="cs_example";r.status="checkout_created";
  mocks.retrieve.mockResolvedValueOnce({id:r.stripe_checkout_session_id,status:"open",amount_total:120000});
  expect((await GET(new Request(link))).status).toBe(409);
  expect(mocks.create).not.toHaveBeenCalled();
});
it("does not recreate a missing session for a checkout already started",async()=>{
  const {r,bind}=setup();await bind();
  r.status="checkout_created";
  expect((await GET(new Request(link))).status).toBe(409);
  expect(mocks.create).not.toHaveBeenCalled();
});
function providerReceipt(p,r) {
  return {
    id:"cs_fixture",url:"https://checkout.stripe.com/fixture",status:"open",payment_status:"unpaid",
    mode:"payment",amount_total:r.amount_due_now_cents,currency:r.currency,customer_email:p.recipient_email,
    metadata:{payment_request_id:r.id,proposal_id:p.id,deal_id:r.deal_id,payment_kind:r.payment_kind,
      product_key:"hosted_event_deposit",pricing_version:r.pricing_version},
  };
}
it.each([
  ["recipient",s=>s.customer_email="someone-else@example.invalid"],
  ["amount",s=>s.amount_total++],
  ["currency",s=>s.currency="cad"],
  ["proposal",s=>s.metadata.proposal_id="different"],
  ["request",s=>s.metadata.payment_request_id="different"],
  ["deal",s=>s.metadata.deal_id="different"],
  ["payment type",s=>s.metadata.payment_kind="full_payment"],
  ["product",s=>s.metadata.product_key="different"],
  ["pricing version",s=>s.metadata.pricing_version="old"],
  ["mode",s=>s.mode="subscription"],
  ["missing metadata",s=>delete s.metadata],
])("withholds mismatched %s for both returned and retrieved receipts",async(_,mutate)=>{
  const {p,r,bind,writes}=setup();await bind();
  vi.stubEnv("EDDY_CLOSING_GUARDS_ENABLED","false");
  const receipt=providerReceipt(p,r);mutate(receipt);
  mocks.create.mockResolvedValueOnce(receipt);
  const res=await GET(new Request(link));
  expect(res.status).toBe(409);
  expect(res.headers.has("location")).toBe(false);
  expect(writes).toEqual([]);
  r.stripe_checkout_session_id=receipt.id;r.status="checkout_created";
  mocks.retrieve.mockResolvedValueOnce(receipt);
  expect((await GET(new Request(link))).status).toBe(409);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(writes).toEqual([]);
});
it.each([{status:"expired"},{status:"complete"},{payment_status:"paid"}])("rejects an unexpected initial checkout state %o",async state=>{
  const {p,r,bind,writes}=setup();await bind();
  mocks.create.mockResolvedValueOnce({...providerReceipt(p,r),...state});
  expect((await GET(new Request(link))).status).toBe(409);
  expect(writes).toEqual([]);
});
it("reuses an exact open checkout without issuing another one",async()=>{
  const {p,r,bind,writes}=setup();await bind();
  const receipt=providerReceipt(p,r);
  r.stripe_checkout_session_id=receipt.id;r.status="checkout_created";
  mocks.retrieve.mockResolvedValueOnce(receipt);
  const response=await GET(new Request(link));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(receipt.url);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(writes).toEqual([]);
});
it("labels a verified partial amount on the mocked checkout",async()=>{
  const {p,r,bind}=setup();await bind();
  mocks.create.mockResolvedValueOnce(providerReceipt(p,r));
  expect((await GET(new Request(link))).status).toBe(303);
  expect(mocks.create.mock.calls[0][0].line_items[0].price_data).toMatchObject({
    unit_amount:30000,product_data:{name:"Sample team game — Deposit"}});
});
it("retires the legacy deposit path including pre-existing drafts",async()=>{
  const {writes}=setup();
  expect((await createSalesResponseDraft(user,form({lead_id:id(1),response_type:"deposit_request"}))).ok).toBe(false);
  expect((await approveAndSendSalesResponse(user,form({id:"old",subject:"Test",body_text:"Test"}))).ok).toBe(false);
  expect(writes).toEqual([]);
  expect(mocks.send).not.toHaveBeenCalled();
});
it.each([
  ["subject","https://buy%2Estripe.com/fixture"],
  ["body_text","https://[bad] and https://checkout。stripe.com/fixture"],
  ["body_text","https://example.invalid/api/stripe/proposal%2Dcheckout?token=fixture"],
])("requires payment review before claiming an encoded link in %s",async(field,url)=>{
  const draft={id:"test",response_type:"availability",body_text:"Original"};
  const table=vi.fn().mockReturnValue({data:draft,error:null});
  mocks.db=createSupabaseAdminMock({tables:{sales_response_drafts:table}});
  const input=form({id:draft.id,subject:"Test",body_text:"Planning",[field]:url});
  const result=await approveAndSendSalesResponse(user,input);
  expect(result.errorCode).toBe("payment_review_required");
  expect(table).toHaveBeenCalledTimes(1);
  expect(table.mock.calls[0][0].calls.map(c=>c.method)).toEqual(["select","eq","in"]);
  expect(mocks.send).not.toHaveBeenCalled();
});

it("rejects a hold whose expiry changed between the summary and the scoped read",async()=>{
  const {row,db,h,writes}=setup();
  row.offer=null;
  h.expires_at="2027-01-13T15:00:00Z";
  expect(await draftScope(db,user,{id:row.deal,prospect_id:row.prospect},60)).toBeNull();
  expect(writes).toEqual([]);
});
it("rejects future or expired reports during approval and checkout",async()=>{
  for (const offset of [1000,-60000]) {
    const {report,approve,bind,p,r,db}=setup();
    report.asOf=new Date(Date.parse(asOf)+offset).toISOString();
    expect(await approve()).toBeNull();
    report.asOf=asOf;
    await bind();
    report.asOf=new Date(Date.parse(asOf)+offset).toISOString();
    expect(await checkoutEvidence(db,p,r)).toBe(false);
  }
});
