const ISO_WITH_OFFSET =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2}):(\d{2}))$/;

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function invalid(): Error {
  // Never echo the configured value: name the variable and the expected shape.
  return new Error(
    "RALLY_NOW must be an ISO 8601 date-time with an explicit offset (Z or ±HH:MM), e.g. 2026-11-17T17:40:00-07:00",
  );
}

function parseFixed(raw: string): Date {
  const match = ISO_WITH_OFFSET.exec(raw);
  if (!match) throw invalid();

  const [, y, mo, d, h, mi, s = "0", , zone, , oh, om] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (month < 1 || month > 12) throw invalid();
  if (day < 1 || day > daysInMonth(year, month)) throw invalid();
  if (Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) throw invalid();
  if (zone !== "Z" && (Number(oh) > 23 || Number(om) > 59)) throw invalid();

  const instant = new Date(raw);
  if (Number.isNaN(instant.getTime())) throw invalid();
  return instant;
}

/**
 * The current instant. This is the only place in the app that reads the clock.
 *
 * - When `RALLY_NOW` is unset, returns the real time (`new Date()`).
 * - When it is set, returns that fixed instant. It must be an ISO date-time
 *   with `Z` or a `±HH:MM` offset; anything else (including an empty value or
 *   an impossible date) throws an `Error` naming `RALLY_NOW`, so a
 *   misconfigured fixed clock fails loudly instead of falling back.
 * - The variable is read on every call, not at module load, so tests can
 *   change it between calls.
 *
 * Server-only by convention: `next.config.ts` enables `cacheComponents`, so a
 * Server Component must call this only after `await connection()` inside a
 * Suspense subtree (see `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/connection.md`).
 * No `'use client'` module may import it, and the variable is never exposed
 * as `NEXT_PUBLIC_`. No Foundation component calls it.
 */
export function now(): Date {
  const raw = process.env.RALLY_NOW;
  if (raw === undefined) return new Date();
  return parseFixed(raw);
}
