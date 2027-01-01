import { notFound } from "next/navigation";
import { getOfficeDb } from "@/lib/server/office-auth";
import { loadRetention } from "@/lib/server/office/retention";
import { loadOpportunityCalendar } from "@/lib/server/office/opportunity-calendar";
import RetentionDashboard from "./retention-dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Retention & Reactivation | Eddy" };

export default async function RetentionPage() {
  const office = await getOfficeDb();
  const review = await loadRetention(office);
  if (!review) notFound();
  const calendar = review.ready ? await loadOpportunityCalendar(office, review.archive) : null;
  return <RetentionDashboard review={review} calendar={calendar} />;
}
