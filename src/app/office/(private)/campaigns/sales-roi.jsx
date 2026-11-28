import Link from "next/link";
import { Card } from "../../office-ui";
import { salesWorkspaceContext } from "@/lib/server/office/sales-workspace";
const dollars = (cents) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(cents) / 100);
export async function SalesCampaignRoi({ db }) {
  const result = await salesWorkspaceContext(db);
  return <Card title="Eddy sales campaigns · lifetime results">
    {result.error ? <p>Sales campaign reporting is unavailable. Lead-source reporting above remains independent.</p> : <>
      <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr><th>Campaign</th><th>Replies</th><th>Qualified opportunities</th><th>Paid bookings</th><th>Net USD receipts</th><th>Recorded costs</th></tr></thead>
        <tbody>{(result.data?.campaigns || []).map((campaign) => <tr key={campaign.id} className="border-t border-white/10"><td className="py-3"><Link href={`/office/campaigns?id=${campaign.id}`} className="text-purple-200 underline">{campaign.name}</Link></td><td>{campaign.replies}</td><td>{campaign.qualified_opportunities}</td><td>{campaign.paid_bookings}</td><td>{dollars(campaign.net_revenue_cents)}</td><td>{campaign.has_recorded_costs ? dollars(campaign.recorded_cost_cents) : "Unknown"}</td></tr>)}</tbody></table></div>
      <p className="mt-3 text-xs text-slate-400">{result.data?.attribution} These lifetime totals are separate from the date-filtered lead-source report above. Actual costs may be incomplete.</p>
    </>}
  </Card>;
}
