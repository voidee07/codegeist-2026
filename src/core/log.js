/**
 * One-line structured logs, readable in `forge logs` and the developer
 * console. Only keys, counts and timings: never page text or personal data.
 *
 *   logLine('analyze', { eco: 'ECO-1', stale: 2, ms: 3120 })
 *   → [analyze] eco=ECO-1 stale=2 ms=3120
 */
export function logLine(tag, fields = {}) {
  const parts = Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${Array.isArray(value) ? value.join(',') || '-' : value}`);
  console.log(`[${tag}] ${parts.join(' ')}`);
}

/** Log a failure with its HTTP status (if any) and rethrow nothing. */
export function logError(tag, error, fields = {}) {
  console.error(`[${tag}] error status=${error?.status ?? '-'} message=${String(error?.message).slice(0, 200)}`, fields);
}

/** Milliseconds since `start`. */
export const since = (start) => Date.now() - start;
