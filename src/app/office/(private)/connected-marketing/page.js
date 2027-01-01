import { notFound } from "next/navigation";
import { getOfficeDb } from "@/lib/server/office-auth";
import { loadMarketing } from "@/lib/server/office/connected-marketing";
import MarketingReport from "./report";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connected marketing | Eddy", robots: { index: false, follow: false } };

export default async function Page() {
  const report = await loadMarketing(await getOfficeDb());
  if (!report) notFound();
  return <MarketingReport report={report} />;
}
