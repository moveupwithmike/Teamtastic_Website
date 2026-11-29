// @vitest-environment node
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
const getOfficeDb = vi.fn();
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb: () => getOfficeDb() }));
vi.mock("../../office-ui", () => ({ Card: ({title,children}) => <section><h3>{title}</h3>{children}</section>, Empty: ({children}) => <p>{children}</p>, formatDate: value => value, buttonClass: "button", inputClass: "input" }));
import Page from "./page";
vi.mock("./eddie-chat", () => ({ default: () => null }));
async function render(result, storage = {}) {
 getOfficeDb.mockResolvedValue({db: createSupabaseAdminMock({tables:{daily_reports: result}, storage})});
 return renderToStaticMarkup(await Page());
}
it("shows database failures without pretending the report history is empty", async () => {
 const html=await render({data:null,error:{message:"private schema detail"}});
 expect(html).toContain('role="alert"');
 expect(html).not.toContain("No daily reports on file");
 expect(html).not.toContain("private schema detail");
});
it("shows a genuine empty history", async () => {
 expect(await render({data:[],error:null})).toContain("No daily reports on file yet");
});
it("keeps written report status and actions visible when voice has not run", async () => {
 const html=await render({data:[{report_date:"2026-11-22",status:"sent",subject:"Daily queue",summary:{open_actions:4}}],error:null});
 expect(html).toContain("2026-11-22"); expect(html).toContain("Nov 22, 2026"); expect(html).not.toContain("Nov 21, 2026"); expect(html).toContain("Written report: sent");
 expect(html).toContain("Open actions: 4"); expect(html).toContain('href="/office"');
 expect(html).toContain("No voice brief generated");
});
it("does not claim a failed written report was sent or expose voice provider details", async () => {
 const html=await render({data:[{report_date:"2026-11-22",status:"failed",voice_brief_status:"unavailable",voice_brief_error:"private provider detail"}],error:null});
 expect(html).toContain("not confirmed sent"); expect(html).toContain("Voice brief unavailable");
 expect(html).not.toContain("private provider detail");
});
it("explains a failed audio link while preserving the written queue", async () => {
 const html=await render({data:[{report_date:"2026-11-22",status:"sent",voice_brief_status:"ready",audio_url:"private.mp3"}],error:null}, {"daily-report-audio":{createSignedUrl: async()=>{throw Error("private storage failure")}}});
 expect(html).toContain("Audio unavailable"); expect(html).toContain("Open your action queue");
 expect(html).not.toContain("private storage failure");
});
it("plays ready audio using a private signed link", async () => {
 const html=await render({data:[{report_date:"2026-11-22",status:"sent",voice_brief_status:"ready",audio_url:"private.mp3",transcript:"Brief transcript"}],error:null});
 expect(html).toContain("https://cdn.example/signed"); expect(html).toContain("Brief transcript");
});

it("distinguishes provider acceptance from confirmed inbox arrival", async()=>{
 const html=await render({data:[{report_date:"2026-11-29",status:"sent"}],error:null});
 expect(html).toContain("Email provider accepted the report");expect(html).toContain("A sent status alone does not confirm inbox arrival");
});
