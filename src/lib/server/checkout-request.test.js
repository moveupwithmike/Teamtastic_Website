// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import { resolveInquiryPaymentRequest } from "./checkout-request";
const values = { lead_id: "qa", pricing_inputs: {}, expires_at: "2099-01-01" };
const stripe = (session) => ({ checkout: { sessions: { retrieve: vi.fn().mockResolvedValue(session) } } });
const row = (overrides = {}) => ({ id:"pr_old",status:"checkout_created",expires_at:"2099-01-01",stripe_checkout_session_id:"cs_test_old",...overrides });
describe("checkout recovery without duplicate charges", () => {
 it.each(["paid","pending"])("uses a read-only return for %s instead of another checkout", async status => {
  const db=createSupabaseAdminMock({tables:{payment_requests:{data:row({status:status==="paid"?"paid":"checkout_created"}),error:null}}});
  const s=stripe({id:"cs_test_old",status:"complete",payment_status:status==="paid"?"paid":"unpaid",payment_intent:{status:"processing"}});
  expect(await resolveInquiryPaymentRequest(db,s,"fp",values)).toEqual({url:"/payment/return?session_id=cs_test_old"});
 });
 it("reuses an open checkout after a declined card instead of opening another payable session",async()=>{
  const db=createSupabaseAdminMock({tables:{payment_requests:{data:row(),error:null}}});
  const s=stripe({id:"cs_test_old",status:"open",payment_status:"unpaid",payment_intent:{status:"requires_payment_method"},url:"https://checkout.stripe.com/pay/old"});
  expect((await resolveInquiryPaymentRequest(db,s,"fp",values)).url).toBe("https://checkout.stripe.com/pay/old");
 });
 it("retries an expired session using one deterministic child and retains the old contract",async()=>{
  const original=row();let child=/** @type {Record<string, any>|null} */(null);let creates=0;
  const db=createSupabaseAdminMock({tables:{payment_requests:({calls,eqValue})=>{
   const insert=calls.find(c=>c.method==="insert");
   if(insert){creates++;child={...insert.args[0],id:"pr_child",stripe_checkout_session_id:null};return {data:child,error:null};}
   if(calls.some(c=>c.method==="update")){original.status="expired";return {data:{id:original.id},error:null};}
   return {data:eqValue("fingerprint")==="fp"?original:child,error:null};
  }}});
  const s=stripe({id:"cs_test_old",status:"expired",payment_status:"unpaid"});
  expect((await resolveInquiryPaymentRequest(db,s,"fp",values)).paymentRequest.id).toBe("pr_child");
  if (!child) throw new Error("Child request not created");
  expect(child.pricing_inputs.retry_of_request_id).toBe("pr_old");
  child.stripe_checkout_session_id="cs_test_child";child.status="checkout_created";
  s.checkout.sessions.retrieve.mockImplementation(async id=>id==="cs_test_old"?{id,status:"expired",payment_status:"unpaid"}:{id,status:"open",payment_status:"unpaid",url:"https://checkout.stripe.com/pay/child"});
  expect((await resolveInquiryPaymentRequest(db,s,"fp",values)).url).toBe("https://checkout.stripe.com/pay/child");
  expect(creates).toBe(1);expect(original.stripe_checkout_session_id).toBe("cs_test_old");
 });
 it("fails closed when a payment lookup fails",async()=>{
  const db=createSupabaseAdminMock({tables:{payment_requests:{data:null,error:{code:"08006"}}}});const s=stripe({});
  await expect(resolveInquiryPaymentRequest(db,s,"fp",values)).rejects.toMatchObject({code:"payment_lookup_unavailable",status:503});expect(s.checkout.sessions.retrieve).not.toHaveBeenCalled();
 });
 it("does not create another request while an old open checkout could still be paid",async()=>{
  const db=createSupabaseAdminMock({tables:{payment_requests:{data:row({expires_at:"2000-01-01"}),error:null}}});
  await expect(resolveInquiryPaymentRequest(db,stripe({status:"open",url:"https://checkout.stripe.com/pay/old"}),"fp",values)).rejects.toMatchObject({code:"payment_request_expired",status:410});
 });
 it.each(["cancelled","mismatch"])("does not reactivate a %s request",async status=>{
  const db=createSupabaseAdminMock({tables:{payment_requests:{data:row({status}),error:null}}});await expect(resolveInquiryPaymentRequest(db,stripe({}),"fp",values)).rejects.toMatchObject({status:409});
 });
 it("handles a concurrent unique-fingerprint insert by re-reading the winning request",async()=>{
  let raced=false;
  const db=createSupabaseAdminMock({tables:{payment_requests:({calls})=>{if(calls.some(c=>c.method==="insert")){raced=true;return{data:null,error:{code:"23505"}};}return {data:raced?row({stripe_checkout_session_id:null}):null,error:null};}}});
  expect((await resolveInquiryPaymentRequest(db,stripe({}),"fp",values)).paymentRequest.id).toBe("pr_old");
 });
});
