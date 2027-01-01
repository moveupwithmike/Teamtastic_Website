import { notFound } from "next/navigation";
import { getOfficeDb } from "@/lib/server/office-auth";
import { loadRetention } from "@/lib/server/office/retention";
import RetentionDashboard from "./retention-dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Retention & Reactivation | Eddy" };

export default async function RetentionPage() {
  const review = await loadRetention(await getOfficeDb());
  if (!review) notFound();
  return <RetentionDashboard review={review} />;
}
