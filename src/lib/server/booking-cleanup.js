export async function recordBookingCleanupFailure(db, {
  bookingId,
  prospectId,
  operation,
  provider,
  resourceId,
  error,
}) {
  const message = String(error?.message || error || "unknown").slice(0, 500);
  const fingerprint = `booking:cleanup:${operation}:${bookingId}:${provider}`;
  const results = await Promise.allSettled([
    Promise.resolve().then(() => db.from("tasks").insert({
      prospect_id: prospectId || null,
      title: `Booking ${provider} cleanup needs attention`,
      description: `${operation} failed for booking ${bookingId}. ${provider} resource ${resourceId || "unknown"} may still be active. Error: ${message}`,
      priority: "urgent",
      due_at: new Date().toISOString(),
      source: "booking_cleanup_failure",
      fingerprint,
    })),
    Promise.resolve().then(() => db.from("agent_log").insert({
      agent_name: "booking-cleanup",
      action: operation,
      outcome: "escalated",
      prospect_id: prospectId || null,
      decision: { booking_id: bookingId, provider, resource_id: resourceId || null },
      error: message,
    })),
  ]);
  for (const [index, result] of results.entries()) {
    const error = result.status === "rejected" ? result.reason : result.value?.error;
    // A duplicate task is already visible to the owner. Other recording errors
    // stay observable without blocking another resource's cleanup.
    if (error && !(index === 0 && error.code === "23505")) {
      console.error("Booking cleanup escalation could not be recorded", { bookingId, operation, channel: index === 0 ? "task" : "audit", code: error?.code || "write_failed" });
    }
  }
}

export async function attemptBookingCleanup(db, options, cleanup) {
  try {
    await cleanup();
    return true;
  } catch (error) {
    await recordBookingCleanupFailure(db, { ...options, error });
    return false;
  }
}
