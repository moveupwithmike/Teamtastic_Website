"use client";

import { useFormStatus } from "react-dom";
import { buttonClass } from "../../office-ui";

export default function CampaignButton({ children, pendingLabel }) {
  const { pending } = useFormStatus();
  return <button className={`${buttonClass} disabled:opacity-60`} disabled={pending}>{pending ? pendingLabel : children}</button>;
}
