import { notFound } from "next/navigation";
import { getOfficeDb } from "@/lib/server/office-auth";
import { loadMarketing } from "@/lib/server/office/connected-marketing";
import { loadArticlePreviews } from "@/lib/server/office/article-previews";
import { loadConversionReview } from "@/lib/server/office/conversion-review";
import { ArticleReview, ConversionReview } from "./review";
import MarketingReport from "./report";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connected marketing | Eddy", robots: { index: false, follow: false } };

export default async function Page() {
  const office = await getOfficeDb();
  const report = await loadMarketing(office);
  if (!report) notFound();
  const [source, review] = report.ready
    ? await Promise.all([loadArticlePreviews(office),loadConversionReview(office)]) : [null,null];
  return <MarketingReport report={report}>
    <ArticleReview source={source} />
    <ConversionReview review={review} />
  </MarketingReport>;
}
