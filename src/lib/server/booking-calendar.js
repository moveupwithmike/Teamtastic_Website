import { getCalendarBusyRanges } from '@/lib/server/google-calendar';
import { overlaps } from '@/lib/server/booking-time';

// The displayed availability can go stale. Recheck the held, buffered range
// immediately before provisioning; an unavailable Calendar must fail closed.
export async function bookingCalendarIsFree({ booking, calendarId, ownerTimezone }) {
  const start = new Date(booking.blocked_starts_at || booking.starts_at);
  const end = new Date(booking.blocked_ends_at || booking.ends_at);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw new Error('invalid_booking_range');
  const busy = await getCalendarBusyRanges({ calendarId, timeMin: start.toISOString(), timeMax: end.toISOString(), timeZone: ownerTimezone });
  return !busy.some(range => overlaps(start, end, range.start, range.end));
}
