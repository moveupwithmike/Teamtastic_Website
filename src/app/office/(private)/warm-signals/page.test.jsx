// @vitest-environment node
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
import {createSupabaseAdminMock} from "@/test/supabase-admin-mock";
const getOfficeDb=vi.fn();
vi.mock("@/lib/server/office-auth",()=>({getOfficeDb:()=>getOfficeDb()}));
vi.mock("../../actions",()=>({configureWarmRelationshipSignals:vi.fn(),retryWarmRelationshipQueue:vi.fn(),recordWarmRelationshipSignal:vi.fn(),reviewWarmRelationshipSignal:vi.fn()}));
vi.mock("../../office-ui",()=>({Card:({title,children})=><section><h3>{title}</h3>{children}</section>,Empty:({children})=><p>{children}</p>,buttonClass:"button",inputClass:"input",formatDate:v=>v}));
import Page from "./page";
async function render(params={},enabled=true,error=null){getOfficeDb.mockResolvedValue({db:createSupabaseAdminMock({tables:{system_config:{data:{warm_relationship_signals_enabled:enabled,closed_lost_reactivation_days:90},error},warm_relationship_signals:{data:[],error:null},eddy_signal_prospects:{data:[],error:null}}})});return renderToStaticMarkup(await Page({searchParams:Promise.resolve(params)}));}
it("explains partial success and offers a retry",async()=>{const html=await render({error:"settings_saved_queue_failed"});expect(html).toContain("Settings were saved, but closed-lost review tasks could not be queued");expect(html).toContain("Retry review queue");expect(html).not.toContain("Warm-signal action completed");});
it("disables retry while paused",async()=>{const html=await render({},false);expect(html).toContain('disabled=""');expect(html).toContain("The review queue is paused");});
it("disables retry if settings could not be loaded",async()=>{const html=await render({},true,{message:"Private schema detail"});expect(html).toContain('disabled=""');expect(html).toContain("Queue settings could not be loaded");expect(html).not.toContain("Private schema detail");});
it.each([0,2])("shows a confirmed retry count of %s",async count=>{expect(await render({success:`queue_refreshed:${count}`})).toContain(`Review queue updated: ${count} new review tasks.`);});

it("explains why an opted-out contact was blocked without implying success",async()=>{const html=await render({error:"suppressed_or_ineligible_prospect"});expect(html).toContain("This contact is suppressed or not eligible for warm outreach review. No signal or review task was created.");expect(html).not.toContain("Warm-signal action completed");});

it("lists only guarded signal contacts and hides the form if verification fails", async () => {
  const tables = {
    system_config: { data: { warm_relationship_signals_enabled: false }, error: null },
    warm_relationship_signals: { data: [], error: null },
    prospects: { data: [{ id: "bad", full_name: "Unfiltered contact" }], error: null },
    eddy_signal_prospects: { data: [{ id: "good", full_name: "Verified contact" }], error: null },
  };
  getOfficeDb.mockResolvedValue({ db: createSupabaseAdminMock({ tables }) });
  const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  expect(html).toContain("Verified contact");
  expect(html).not.toContain('value="closed_lost_reactivation"');
  expect(html).not.toContain("Unfiltered contact");
  getOfficeDb.mockResolvedValue({ db: createSupabaseAdminMock({ tables: { ...tables,
    eddy_signal_prospects: { data: null, error: { message: "unavailable" } } } }) });
  const blocked = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  expect(blocked).toContain("Signal entry is unavailable");
  expect(blocked).not.toContain("Create review task");
});
