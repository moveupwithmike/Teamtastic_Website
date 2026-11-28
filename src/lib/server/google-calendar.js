import { HTTP_TIMEOUT_MS } from "@/lib/server/http";

function requireCalendarCredentials() {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_CALENDAR_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) throw new Error("calendar_credentials_missing");
  return { clientId, clientSecret, refreshToken };
}

export async function getGoogleCalendarAccessToken() {
  const { clientId, clientSecret, refreshToken } = requireCalendarCredentials();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS.default),
  });
  if (!response.ok) throw new Error(`calendar_token_${response.status}`);
  const data = await response.json();
  if (!data.access_token) throw new Error("calendar_token_missing");
  return data.access_token;
}

export async function getCalendarBusyRanges({ calendarId, timeMin, timeMax, timeZone }) {
  const accessToken = await getGoogleCalendarAccessToken();
  const response = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin, timeMax, timeZone, items: [{ id: calendarId }] }),
    cache: "no-store",
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS.default),
  });
  if (!response.ok) throw new Error(`calendar_freebusy_${response.status}`);
  const data = await response.json();
  const calendar = data.calendars?.[calendarId];
  if (calendar?.errors?.length) throw new Error(`calendar_freebusy_${calendar.errors[0]?.reason || "error"}`);
  if (!calendar || !Array.isArray(calendar.busy)) throw new Error("calendar_freebusy_incomplete");
  const ranges = calendar.busy.map((range) => ({
    start: new Date(range.start),
    end: new Date(range.end),
  }));
  if (ranges.some(range => !Number.isFinite(range.start.getTime()) || !Number.isFinite(range.end.getTime()) || range.end <= range.start)) {
    throw new Error("calendar_freebusy_invalid_range");
  }
  return ranges;
}

export async function createCalendarEvent({ calendarId, summary, description, startsAt, endsAt, timeZone, attendeeEmail, attendeeName }) {
  const accessToken = await getGoogleCalendarAccessToken();
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=all`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: summary.slice(0, 200),
        description,
        start: { dateTime: startsAt, timeZone },
        end: { dateTime: endsAt, timeZone },
        attendees: [{ email: attendeeEmail, displayName: attendeeName }],
        guestsCanModify: false,
        guestsCanInviteOthers: false,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS.default),
    },
  );
  if (!response.ok) throw new Error(`calendar_event_${response.status}`);
  const data = await response.json();
  if (!data.id) throw new Error("calendar_event_missing_id");
  return { eventId: data.id };
}

export async function deleteCalendarEvent(calendarId, eventId) {
  const accessToken = await getGoogleCalendarAccessToken();
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${eventId}?sendUpdates=all`,
    { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(HTTP_TIMEOUT_MS.default) },
  );
  if (!response.ok && response.status !== 404 && response.status !== 410) throw new Error(`calendar_delete_${response.status}`);
}
