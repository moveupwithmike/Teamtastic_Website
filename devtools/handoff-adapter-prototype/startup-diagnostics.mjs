// Local test diagnostics only. Preserve the original error and never retry here.
export async function startupStep(record, phase, operation, { sanitize, persist } = {}) {
  const clean = value => String(sanitize ? sanitize(String(value ?? '')) : value ?? '')
    .replace(/(postgres(?:ql)?:\/\/[^\s:/]+:)[^@\s]+@/gi, '$1[REDACTED]@');
  const item = { phase, status: 'running', started: new Date().toISOString() };
  (record.startup_steps ||= []).push(item);
  await persist?.();
  const started = performance.now();
  try {
    const value = await operation();
    item.status = 'passed';
    return value;
  } catch (error) {
    item.status = 'failed';
    item.error = {
      message: clean(error.message).slice(0, 1000), kind: error.kind || null,
      exit_code: error.exit_code ?? null, signal: error.signal ?? null,
      sqlstate: String(error.stderr || '').match(/(?:ERROR|FATAL):\s+([0-9A-Z]{5}):/)?.[1] || null,
      stderr: clean(error.stderr).slice(0, 4000),
    };
    record.failed_startup_phase = phase;
    throw error;
  } finally {
    item.elapsed_ms = Math.round(performance.now() - started);
    await persist?.();
  }
}
