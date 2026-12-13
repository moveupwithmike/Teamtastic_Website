import CorporateLeadForm from "@/components/CorporateLeadForm";
import { requireOfficeUser } from "@/lib/server/office-auth";
import { sendGameShowTestConfirmation } from "./actions";

export default async function GameShowConfirmationTestPage() {
  const user = await requireOfficeUser();

  return (
    <section className="mx-auto max-w-xl">
      <h2 className="mb-2 text-3xl font-bold">Game Show confirmation test</h2>
      <p className="mb-6 text-slate-400">Check the requested date and player count in the customer confirmation. Tests are excluded from lead reports and conversion tracking.</p>
      <CorporateLeadForm
        starterGameShow
        eyebrow="Test mode"
        title="Request your date"
        submitLabel="Send test confirmation"
        testRecipient={user.email}
        sendTestConfirmationAction={sendGameShowTestConfirmation}
      />
    </section>
  );
}
