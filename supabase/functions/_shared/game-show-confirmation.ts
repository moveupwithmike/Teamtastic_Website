export function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function gameShowConfirmationEmail({ name, date, players }: { name: unknown; date: unknown; players: unknown }) {
  const eventDate = new Date(`${date}T00:00:00Z`);
  const requestedDate = Number.isNaN(eventDate.getTime())
    ? "To be confirmed"
    : new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(eventDate);

  const heading = "We received your Game Show date request";
  const greeting = `Thanks, ${String(name ?? "")}!`;
  const playerCount = String(players || "To be confirmed");
  const followUp = "Michael will follow up within one business day to confirm availability and share booking details.";

  return {
    subject: "We received your Teamtastic Game Show date request",
    text: [
      heading,
      "",
      greeting,
      "",
      `Requested date: ${requestedDate}`,
      `Number of players: ${playerCount}`,
      "",
      followUp,
    ].join("\n"),
    html: `<h1>${heading}</h1>
        <p>${escapeHtml(greeting)}</p>
        <dl>
          <dt><strong>Requested date</strong></dt><dd>${requestedDate}</dd>
          <dt><strong>Number of players</strong></dt><dd>${escapeHtml(playerCount)}</dd>
        </dl>
        <p>${followUp}</p>`,
  };
}
