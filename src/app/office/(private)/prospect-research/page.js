import { notFound } from "next/navigation";
import { getOfficeDb } from "@/lib/server/office-auth";
import { loadProspectResearch } from "@/lib/server/office/prospect-research";
import ResearchDashboard from "./research-dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Prospect research | Eddy", robots: { index: false, follow: false } };

export default async function ResearchPage() {
  const snapshot = await loadProspectResearch(await getOfficeDb());
  if (!snapshot) notFound();
  return <ResearchDashboard snapshot={snapshot} />;
}
