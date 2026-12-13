export function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function gameShowConfirmationEmail({ name, date, players }: { name: unknown; date: unknown; players: unknown }) {
  const eventDate = new Date(`${date}T00:00:00Z`);
  const requestedDate = Number.isNaN(eventDate.getTime())
    ? "To be confirmed"
    : new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(eventDate);

  return {
    subject: "We received your Teamtastic Game Show date request",
    html: `<h1>We received your Game Show date request</h1>
        <p>Thanks, ${escapeHtml(name)}!</p>
        <dl>
          <dt><strong>Requested date</strong></dt><dd>${requestedDate}</dd>
          <dt><strong>Number of players</strong></dt><dd>${escapeHtml(players || "To be confirmed")}</dd>
        </dl>
        <p>Michael will follow up within one business day to confirm availability and share booking details.</p>`,
  };
}
