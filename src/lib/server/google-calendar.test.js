// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getCalendarBusyRanges } from './google-calendar';
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_ID', 'qa');
  vi.stubEnv('GOOGLE_CALENDAR_CLIENT_SECRET', 'qa');
  vi.stubEnv('GOOGLE_CALENDAR_REFRESH_TOKEN', 'qa');
  fetchMock.mockReset().mockResolvedValueOnce({ ok: true, json: async () => ({ access_token: 'qa' }) });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const check = () => getCalendarBusyRanges({ calendarId: 'primary', timeMin: '2026-12-01T14:00:00Z', timeMax: '2026-12-01T15:00:00Z', timeZone: 'America/New_York' });
it.each([{}, {calendars:{}}, {calendars:{primary:{}}}])('rejects an incomplete free/busy response: %j', async body => {
  fetchMock.mockResolvedValueOnce({ok:true,json:async()=>body});
  await expect(check()).rejects.toThrow('calendar_freebusy_incomplete');
});
it('accepts an explicitly empty calendar', async () => {
  fetchMock.mockResolvedValueOnce({ok:true,json:async()=>({calendars:{primary:{busy:[]}}})});
  await expect(check()).resolves.toEqual([]);
});
it('rejects invalid busy ranges', async () => {
  fetchMock.mockResolvedValueOnce({ok:true,json:async()=>({calendars:{primary:{busy:[{start:'invalid',end:'invalid'}]}}})});
  await expect(check()).rejects.toThrow('calendar_freebusy_invalid_range');
});
