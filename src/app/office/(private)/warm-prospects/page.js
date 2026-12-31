import { notFound } from "next/navigation";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { hostedOwner, loadHostedReview } from "@/lib/server/office/hosted-review";
import HostedReview from "./hosted-review";

export const dynamic = "force-dynamic";
export const metadata = { title: "Warm Prospects — Events You Hosted for Other Providers | Eddy" };

export default async function PreviouslyHostedPage() {
  const user = await requireOfficeUser();
  if (!hostedOwner(user)) notFound();
  const rows = await loadHostedReview(getSupabaseAdmin());
  if (!rows) return (
    <section className="rounded-2xl border border-amber-300/30 p-6">
      <h2 className="text-xl font-semibold">Warm Prospects — Events You Hosted for Other Providers</h2>
      <p role="alert" className="mt-3 text-amber-200">The complete private review could not be verified. Counts are unavailable. Outreach remains disabled.</p>
    </section>
  );
  return <HostedReview rows={rows} />;
}
