import { canSeeSalesBrief, loadSalesBrief } from "@/lib/server/office/morning-sales-brief";
import MorningSalesBrief from "../morning-sales-brief";
import { getOfficeDb } from "@/lib/server/office-auth";
import { Card, Empty } from "../../office-ui";
import EddieChat from "./eddie-chat";

const AUDIO_BUCKET = "daily-report-audio";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

export default async function MorningBriefPage({ searchParams } = { searchParams: undefined }) {
  const office = await getOfficeDb();
  const { db } = office;
  const pilot = canSeeSalesBrief(office.user);
  if (pilot && (await searchParams)?.view !== "archive") {
    const brief = await loadSalesBrief(office);
    return <div className="space-y-5">
      <MorningSalesBrief brief={brief} />
      <a className="inline-block text-sm text-purple-200 underline" href="/office/morning-brief?view=archive">
        Open saved reports and chat →
      </a>
    </div>;
  }
  const { data: reports, error } = await Promise.resolve(db
    .from("daily_reports")
    .select("report_date,status,subject,summary,transcript,audio_url,voice_brief_status")
    .order("report_date", { ascending: false })
    .limit(14)).catch(() => ({ data: null, error: true }));

  const rows = reports || [];
  const withSignedUrls = await Promise.all(rows.map(async (row) => {
    if (row.voice_brief_status !== "ready" || !row.audio_url) return { ...row, signedUrl: null };
    const { data, error: signingError } = await Promise.resolve(db.storage.from(AUDIO_BUCKET).createSignedUrl(row.audio_url, SIGNED_URL_TTL_SECONDS)).catch(() => ({ data: null, error: true }));
    return { ...row, signedUrl: signingError ? null : data?.signedUrl || null };
  }));

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-bold">Eddie&apos;s morning brief</h2>
        <p className="mt-2 text-slate-400">
          Listen to your daily briefing, then ask follow-up questions or give Eddie a task.
        </p>
      </div>
      {pilot && <a className="text-purple-200 underline" href="/office/morning-brief">Return to today’s sales brief</a>}
      <EddieChat
        realtimeConfigured={Boolean(process.env.OPENAI_API_KEY)}
        elevenLabsConfigured={Boolean(process.env.ELEVENLABS_API_KEY)}
      />
      <Card title="Recent briefs from Eddie" count={withSignedUrls.length} tone={withSignedUrls.length ? "purple" : "green"}>
        <div className="space-y-4">
          {withSignedUrls.map((row) => (
            <div key={row.report_date} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400"><time dateTime={row.report_date}>{new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(`${row.report_date}T00:00:00Z`))}</time></p>
              {row.voice_brief_status === "ready" && row.signedUrl && (
                <>
                  <audio className="mt-3 w-full" controls preload="none" src={row.signedUrl}>
                    Your browser does not support inline audio playback.
                  </audio>
                  {row.transcript && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{row.transcript}</p>}
                </>
              )}
              <p className="mt-3 text-sm text-slate-300">{row.subject || "Daily action queue"}</p>
              <p className="mt-1 text-sm text-slate-400">Written report: {row.status === "sent" ? "sent" : "not confirmed sent"}.</p>
              {row.status === "sent" && <p className="mt-1 text-xs text-slate-400">Email provider accepted the report. A sent status alone does not confirm inbox arrival.</p>}
              {Number.isFinite(row.summary?.open_actions) && <p className="mt-1 text-sm text-slate-300">Open actions: {row.summary.open_actions}</p>}
              <a href="/office" className="mt-2 inline-block text-sm text-purple-300">Open your action queue</a>
              {row.voice_brief_status === "unavailable" && <p className="mt-3 text-sm text-amber-300">Voice brief unavailable for this date.</p>}
              {row.voice_brief_status === "ready" && !row.signedUrl && <p className="mt-3 text-sm text-amber-300">Audio unavailable. Refresh this page to try again.</p>}
              {(!row.voice_brief_status || row.voice_brief_status === "pending") && <p className="mt-3 text-sm text-slate-500">No voice brief generated for this date.</p>}
            </div>
          ))}
          {error && <p role="alert" className="text-amber-300">Daily reports could not be loaded. Refresh this page to try again.</p>}
          {!error && !withSignedUrls.length && <Empty>No daily reports on file yet.</Empty>}
        </div>
      </Card>
    </div>
  );
}
