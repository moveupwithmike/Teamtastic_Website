import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const render = element => { document.body.innerHTML = renderToStaticMarkup(element); };
const text = () => document.body.textContent;
const link = name => Array.from(document.querySelectorAll('a')).find(a => a.textContent.trim() === name);
import { describe, expect, it } from 'vitest';
import { BookingConfirmation } from './BookingScheduler';
const booking = { startsAt: '2026-12-17T19:00:00Z', joinUrl: 'https://zoom.us/j/test', manageUrl: 'https://www.teamtastic.events/book/manage/test-token' };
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
