import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import useAvailability from './useAvailability';
import AvailabilityVerification from './AvailabilityVerification';
import BookingScheduler from './BookingScheduler';
import BookingManage from './BookingManage';

vi.mock('./TurnstileWidget', () => ({default: ({onToken}) => <button onClick={()=>onToken('test-token')}>Complete verification</button>}));
let root, host, current;
const fetchMock=vi.fn();
const response=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});
function Harness({date='2026-12-01'}) {
  const availability=useAvailability({date,bookingType:'intro-call-15',visitorTimezone:'America/New_York'});
  useEffect(()=>{current=availability;});
  return <><AvailabilityVerification {...availability}/><output>{JSON.stringify(availability.result)}</output></>;
}
const render=async date=>{await act(async()=>root.render(<Harness date={date}/>));};
const click=async text=>{const button=[...host.querySelectorAll('button')].find(b=>b.textContent===text);expect(button).toBeTruthy();await act(async()=>button.click());};
beforeEach(()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  host=document.createElement('div');document.body.append(host);root=createRoot(host);
  vi.stubGlobal('fetch',fetchMock);fetchMock.mockReset();
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});

it('verifies once and browses fourteen dates without consuming more challenge attempts',async()=>{
  fetchMock.mockImplementation(async(url,options)=>url.includes('availability-access')
    ? response(options?.method==='POST'?200:403,{success:options?.method==='POST'})
    : response(200,{available:true,slots:[{startsAt:new URL('https://qa'+url).searchParams.get('date')}]}));
  await render('2026-12-01');await click('Complete verification');
  for(let i=1;i<=14;i++){await render(`2026-12-${String(i).padStart(2,'0')}`);expect(current.result.slots[0].startsAt).toBe(`2026-12-${String(i).padStart(2,'0')}`);}
  expect(fetchMock.mock.calls.filter(([u,o])=>u.includes('availability-access')&&o?.method==='POST')).toHaveLength(1);
  expect(fetchMock.mock.calls.filter(([u,o])=>u.includes('availability-access')&&o?.method!=='POST')).toHaveLength(1);
});

it('restores a verified session without mounting another challenge',async()=>{
  fetchMock.mockImplementation(async url=>response(200,url.includes('availability-access')?{success:true}:{available:true,slots:[]}));
  await render();expect(host.textContent).not.toContain('Complete verification');expect(current.access.status).toBe('ready');
  expect(fetchMock.mock.calls.some(([,o])=>o?.method==='POST')).toBe(false);
});

it.each([429,503])('stops automatic retries after verification HTTP %s and offers a deliberate retry',async status=>{
  fetchMock.mockImplementation(async (url,options)=>response(options?.method==='POST'?status:403,{success:false,reason:status===429?'rate_limited':'verification_unavailable'}));
  await render();await click('Complete verification');
  expect(current.access.status).toBe('error');expect(host.textContent).toContain('Retry verification');
  expect(host.textContent).not.toContain('Complete verification');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await click('Retry verification');expect(fetchMock).toHaveBeenCalledTimes(3);expect(current.access.status).toBe('challenge');
});

it('re-verifies an expired session, clears old slots and then reloads the date',async()=>{
  let checks=0;
  fetchMock.mockImplementation(async url=>{
    if(url.includes('availability-access'))return response(200,{success:true});
    checks++;return checks===2?response(403,{reason:'bot_verification_required'}):response(200,{available:true,slots:[{startsAt:'slot-'+checks}]});
  });
  await render('2026-12-01');expect(current.result.slots[0].startsAt).toBe('slot-1');
  await render('2026-12-02');expect(current.access.status).toBe('challenge');expect(current.result.slots).toEqual([]);
  await click('Complete verification');expect(current.access.status).toBe('ready');expect(current.result.slots[0].startsAt).toBe('slot-3');
});

it('ignores an old date response that resolves after a newer date',async()=>{
  let finishOld;
  fetchMock.mockImplementation(async url=>url.includes('availability-access')?response(200,{success:true}):url.includes('2026-12-01')?new Promise(resolve=>{finishOld=resolve;}):response(200,{available:true,slots:[{startsAt:'new-date'}]}));
  await render('2026-12-01');await render('2026-12-02');
  await act(async()=>finishOld(response(200,{available:true,slots:[{startsAt:'old-date'}]})));
  expect(current.result.slots).toEqual([{startsAt:'new-date'}]);
});

it('recovers from a network failure only after the client chooses retry',async()=>{
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  await render();expect(current.access.status).toBe('error');expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValue(response(403,{success:false}));await click('Retry verification');expect(current.access.status).toBe('challenge');
});

it('keeps verification mounted while the actual booking page browses all fourteen dates',async()=>{
  fetchMock.mockImplementation(async(url,options)=>{
    if(url==='/api/bookings/config')return response(200,{ready:true,ownerTimezone:'America/New_York',minimumNoticeMinutes:0,bookingTypes:[{slug:'intro-call-15',name:'Planning call',duration_minutes:15}]});
    if(url.includes('availability-access'))return response(options?.method==='POST'?200:403,{success:options?.method==='POST'});
    const date=new URL('https://qa'+url).searchParams.get('date');
    return response(200,{available:true,slots:[{startsAt:date+'T14:00:00Z',endsAt:date+'T14:15:00Z'}]});
  });
  await act(async()=>root.render(<BookingScheduler fallbackUrl="https://www.teamtastic.events/contact"/>));await click('Complete verification');
  const dates=[...host.querySelectorAll('button')].filter(b=>/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat),/.test(b.textContent));
  expect(dates).toHaveLength(14);
  for(const button of dates){await act(async()=>button.click());expect(host.textContent).not.toContain('Complete verification');expect(host.querySelectorAll('[aria-pressed]')).toHaveLength(1);}
  expect(fetchMock.mock.calls.filter(([u,o])=>u.includes('availability-access')&&o?.method==='POST')).toHaveLength(1);
  expect(fetchMock.mock.calls.filter(([u,o])=>u.includes('availability-access')&&o?.method!=='POST')).toHaveLength(1);
});

it('clears a selected reschedule time when changing dates and does not hang on the same date',async()=>{
  fetchMock.mockImplementation(async url=>{
    if(url.includes('availability-access'))return response(200,{success:true});
    const date=new URL('https://qa'+url).searchParams.get('date');
    return response(200,{available:true,slots:[{startsAt:date+'T14:00:00Z',endsAt:date+'T14:15:00Z'}]});
  });
  await act(async()=>root.render(<BookingManage token="qa-only" bookingTypeSlug="intro-call-15" visitorTimezone="America/New_York"/>));
  await click('Reschedule');
  const dates=[...host.querySelectorAll('button')].filter(b=>/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat),/.test(b.textContent));
  await act(async()=>dates[0].click());expect(host.querySelectorAll('[aria-pressed]')).toHaveLength(1);
  await act(async()=>host.querySelector('[aria-pressed]').click());await click('Complete verification');
  expect([...host.querySelectorAll('button')].find(b=>b.textContent.trim()==='Confirm new time').disabled).toBe(false);
  await act(async()=>dates[1].click());
  expect([...host.querySelectorAll('button')].find(b=>b.textContent.trim()==='Confirm new time').disabled).toBe(true);
  expect(host.querySelector('[aria-pressed=true]')).toBeNull();
  expect(fetchMock.mock.calls.filter(([u])=>u.includes('availability-access'))).toHaveLength(1);
});
