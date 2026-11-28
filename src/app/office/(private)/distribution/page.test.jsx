// @vitest-environment node
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
const getOfficeDb = vi.fn();
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb: () => getOfficeDb() }));
vi.mock("../../office-ui", () => ({ Card: ({title,children}) => <section><h3>{title}</h3>{children}</section>, Empty: ({children}) => <p>{children}</p>, formatDate: value => value, buttonClass: "button", inputClass: "input" }));
import Page from "./page";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/office/social-publishers", () => ({platformStatus:()=>({ready:false,reason:"Off"})}));
vi.mock("@/lib/server/office/social-voice", () => ({buildVoiceContext:async()=>({signatures:[]})}));
vi.mock("./social-media-field", () => ({default:()=>null}));
vi.mock("./render-video-recorder", () => ({default:()=> <button>Render video in this tab</button>}));
vi.mock("../../actions", () => ({createSocialItem:()=>{},reviseSocialItem:()=>{},approveSocialItem:()=>{},rejectSocialItem:()=>{},scheduleSocialItem:()=>{},rescheduleSocialItem:()=>{},pauseScheduledSocialItem:()=>{},publishSocialItem:()=>{},retrySocialPublish:()=>{},runMorningGenerator:()=>{},refreshSocialMeasurement:()=>{},queueSocialVideoRender:()=>{},toggleOfficeAutopilot:()=>{},runOfficeAutopilot:()=>{}}));
async function render(status,params={}) {
 const tables={distribution_items:{data:[{id:"video-qa",format:"video",status:"draft",channel:"linkedin",title:"QA",media:[]}],error:null},social_accounts:{data:[]},distribution_item_events:{data:[]},system_config:{data:{social_master_enabled:false}},social_video_renders:{data:status?[{id:"job-qa",item_id:"video-qa",status}]:[]},autopilot_runs:{data:[]}};
 getOfficeDb.mockResolvedValue({db:createSupabaseAdminMock({tables})});
 return renderToStaticMarkup(await Page({searchParams:Promise.resolve(params)}));
}
it.each(["pending","rendering"])("allows recovery for a %s render", async(status)=>{
 const html=await render(status);expect(html).toContain("Render video in this tab");expect(html).not.toContain("Queue render");
});
it.each(["failed","canceled",null])("allows a new render after %s",async(status)=>{
 expect(await render(status)).toContain("Queue render");
});
it("does not offer duplicate rendering for a finished job",async()=>{
 const html=await render("done"); expect(html).not.toContain("Render video in this tab");expect(html).not.toContain("Queue render");
});

it.each([
 ['generator_context_failed','could not load approved brand wording'],
 ['generator_setup_missing','Add approved brand wording'],
 ['generator_run_in_progress','draft run is still open'],
 ['generator_receipt_failed','Drafts may have been saved'],
])('explains generator failure %s without claiming a successful run',async(error,message)=>{
 const html=await render(null,{error});expect(html).toContain(message);expect(html).not.toContain('The item stayed where it was');
});
