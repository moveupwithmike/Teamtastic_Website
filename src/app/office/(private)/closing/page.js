import { notFound } from "next/navigation";
import { getOfficeDb } from "@/lib/server/office-auth";
import { loadClosingReview } from "@/lib/server/office/closing-review";
import ClosingDashboard from "./dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title:"Proposals & closing | Eddy", robots:{index:false,follow:false} };

export default async function Page() {
  const review = await loadClosingReview(await getOfficeDb());
  if (!review) notFound();
  return <ClosingDashboard review={review}/>;
}
