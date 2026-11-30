import PaymentReturn from "@/components/PaymentReturn";

export const metadata = {
  title: "Payment status | Teamtastic",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PaymentReturnPage({ searchParams }) {
  const params = await searchParams;
  const sessionId = typeof params?.session_id === "string" ? params.session_id : "";
  return <PaymentReturn sessionId={sessionId} cancelled={params?.payment === "cancelled"} />;
}
