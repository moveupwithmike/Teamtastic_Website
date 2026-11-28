// @vitest-environment node
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
import {createSupabaseAdminMock} from "@/test/supabase-admin-mock";
import Page from "./page";
const getOfficeDb=vi.fn();
vi.mock("@/lib/server/office-auth",()=>({getOfficeDb:()=>getOfficeDb()}));
vi.mock("../../actions",()=>({approveAndSendSalesResponse:()=>{},createSalesResponseDraft:()=>{},reconcileSalesResponseSend:()=>{}}));
vi.mock("../../office-ui",()=>({Card:({title,children})=><section><h3>{title}</h3>{children}</section>,Empty:({children})=><p>{children}</p>,ProspectLink:()=>null,buttonClass:"button",inputClass:"input",formatDate:x=>x}));
async function render(status=null,error=null,success=null){const tables={leads:{data:[]},sales_response_drafts:{data:status?[{id:"r1",lead_id:"l1",recipient_email:"qa@example.invalid",subject:"QA subject",body_text:"QA body",recommended_package:"QA",response_type:"availability",status}]:[],error},event_capacity_holds:{data:[]},deals:{data:[]},sales_response_revisions:{data:[]}};getOfficeDb.mockResolvedValue({db:createSupabaseAdminMock({tables})});return renderToStaticMarkup(await Page({searchParams:Promise.resolve({success})}));}
it("shows an accepted-but-unrecorded reply with recovery instead of a send button",async()=>{const html=await render("reconcile_required");expect(html).toContain("Record accepted email");expect(html).toContain("without resending");expect(html).toContain('readOnly=""');expect(html).not.toContain("Approve and send");});
it("does not disguise a failed recovery queue lookup as an empty queue",async()=>{const html=await render(null,{message:"Private detail"});expect(html).toContain('role="alert"');expect(html).toContain("could not be loaded");expect(html).not.toContain("No response is awaiting");expect(html).not.toContain("Private detail");});
it("keeps genuine empty queues separate from load failures",async()=>{expect(await render()).toContain("No response is awaiting approval");});
it("describes provider acceptance without claiming inbox delivery",async()=>{const html=await render(null,null,"response_sent");expect(html).toContain("Inbox delivery is not confirmed here");expect(html).not.toContain("approved, delivered");});
it("confirms recovery without claiming another email was sent",async()=>{expect(await render(null,null,"response_reconciled")).toContain("No new email was sent");});
