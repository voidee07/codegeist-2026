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

/**
 * Phase timer: `const t = stopwatch(); ...; t.lap('search'); ...; t.lap('fetch')`.
 * Laps with the same name add up. `t.fields()` → { ms_search: 412.3, ms_fetch: 980.1 }.
 */
export function stopwatch() {
  let last = performance.now();
  const laps = {};
  return {
    lap(name) {
      const now = performance.now();
      laps[name] = (laps[name] || 0) + (now - last);
      last = now;
    },
    laps,
    fields: () => Object.fromEntries(Object.entries(laps).map(([k, v]) => [`ms_${k}`, Math.round(v * 10) / 10])),
  };
}
