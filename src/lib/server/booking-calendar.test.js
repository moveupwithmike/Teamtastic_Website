// @vitest-environment node
import {beforeEach,expect,it,vi} from 'vitest';
import {bookingCalendarIsFree} from './booking-calendar';
const busy=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/server/google-calendar',()=>({getCalendarBusyRanges:(...args)=>busy(...args)}));
const options={calendarId:'primary',ownerTimezone:'America/New_York',booking:{starts_at:'2026-12-17T14:00:00Z',ends_at:'2026-12-17T14:15:00Z',blocked_starts_at:'2026-12-17T13:55:00Z',blocked_ends_at:'2026-12-17T14:25:00Z'}};
beforeEach(()=>{busy.mockReset();});
it('checks the buffered range and rejects a conflict after the call ends',async()=>{
 busy.mockResolvedValue([{start:new Date('2026-12-17T14:20:00Z'),end:new Date('2026-12-17T14:30:00Z')}]);
 expect(await bookingCalendarIsFree(options)).toBe(false);
 expect(busy).toHaveBeenCalledWith(expect.objectContaining({timeMin:'2026-12-17T13:55:00.000Z',timeMax:'2026-12-17T14:25:00.000Z'}));
});
it('permits an adjacent external appointment at the buffered boundary',async()=>{
 busy.mockResolvedValue([{start:new Date('2026-12-17T14:25:00Z'),end:new Date('2026-12-17T14:40:00Z')}]);
 expect(await bookingCalendarIsFree(options)).toBe(true);
});
it('does not treat an unavailable calendar as free',async()=>{
 busy.mockRejectedValue(new Error('offline'));await expect(bookingCalendarIsFree(options)).rejects.toThrow('offline');
});
