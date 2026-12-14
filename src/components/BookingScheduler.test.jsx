import React, { act, useEffect } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { bookingPath, readBookingPrefill, saveBookingPrefill } from '@/lib/booking-prefill';
import BookingScheduler, { BookingConfirmation } from './BookingScheduler';

const render = element => { document.body.innerHTML = renderToStaticMarkup(element); };
const text = () => document.body.textContent;
const link = name => Array.from(document.querySelectorAll('a')).find(a => a.textContent.trim() === name);
const booking = { startsAt: '2026-12-17T19:00:00Z', joinUrl: 'https://zoom.us/j/test', manageUrl: 'https://www.teamtastic.events/book/manage/test-token' };

vi.mock('@/components/useAvailability', () => ({
  default: () => ({ access: { status: 'ready' }, result: { slots: [{ startsAt: booking.startsAt }] } }),
}));
vi.mock('@/components/TurnstileWidget', () => ({
  default: function TestVerification({ onToken }) {
    useEffect(() => onToken('verification-token'), [onToken]);
    return null;
  },
}));

describe('website booking confirmation', () => {
  it('preserves the confirmed booking and useful links when its email fails', () => {
    render(<BookingConfirmation booking={{ ...booking, confirmationEmailSent: false }} email="qa@example.invalid" timeZone="America/New_York" />);
    expect(text()).toContain('You’re booked!');
    expect(document.querySelector('[role=alert]')?.textContent).toContain('You don’t need to book again');
    expect(text()).toContain('Thursday, December 17, 2026 at 2:00 PM');
    expect(link('Manage this booking')?.getAttribute('href')).toBe(booking.manageUrl);
    expect(link('Zoom join link')?.getAttribute('href')).toBe(booking.joinUrl);
  });
  it('shows normal confirmation copy when email is accepted', () => {
    render(<BookingConfirmation booking={{ ...booking, confirmationEmailSent: true }} email="qa@example.invalid" timeZone="America/New_York" />);
    expect(document.querySelector('[role=alert]')).toBeNull();
    expect(text()).toContain('Check qa@example.invalid');
  });
});

it('submits privately prefilled details with the original inquiry reference and clears them on success', async () => {
  const submissionId = '11111111-1111-4111-8111-111111111111';
  const contact = { name: 'Morgan Lee', email: 'morgan@example.com', company: 'Example Events' };
  const fetchMock = vi.fn(async (path, _options) => path === '/api/bookings/config'
    ? Response.json({ ready: true, ownerTimezone: 'America/New_York', bookingTypes: [] })
    : Response.json({ success: true, ...booking }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  saveBookingPrefill(submissionId, contact);
  const previousUrl = window.location.href;
  window.history.replaceState(null, '', bookingPath(submissionId));
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<BookingScheduler fallbackUrl="https://calendly.com/teamtastic-events/15min" />));
    const slot = Array.from(container.querySelectorAll('button')).find((button) => button.hasAttribute('aria-pressed'));
    await act(async () => slot.click());
    const fields = Object.fromEntries(Array.from(container.querySelectorAll('input'), (input) => [input.placeholder, input.value]));
    expect(fields).toMatchObject({ 'Your name': contact.name, 'Your email': contact.email, 'Company (optional)': contact.company });

    const confirm = Array.from(container.querySelectorAll('button')).find((button) => button.textContent.trim() === 'Confirm booking');
    await act(async () => confirm.click());
    const [, request] = fetchMock.mock.calls.find(([path]) => path === '/api/bookings/confirm');
    expect(JSON.parse(request.body)).toMatchObject({ ...contact, submissionId, turnstileToken: 'verification-token' });
    expect(container.textContent).toContain('You’re booked!');
    expect(readBookingPrefill()).toEqual({ name: '', email: '', company: '', submissionId });
  } finally {
    act(() => root.unmount());
    container.remove();
    window.history.replaceState(null, '', previousUrl);
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
  }
});
