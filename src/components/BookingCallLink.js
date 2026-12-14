"use client";

import { bookingPath, saveBookingPrefill } from "@/lib/booking-prefill";

export default function BookingCallLink({ submissionId, contact, onClick, className, children }) {
  return (
    <a
      href={bookingPath(submissionId)}
      onClick={() => {
        saveBookingPrefill(submissionId, contact);
        onClick?.();
      }}
      className={className}
    >
      {children}
    </a>
  );
}
