/**
 * Zoned-time adapter: converts between UTC instants and wall-clock dates and
 * times in an IANA time zone, using only `Intl`.
 *
 * Pure and client-safe: no clock reads, no `server-only`, no dependencies.
 * Nothing here depends on the process time zone.
 */

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export type LocalParts = {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  weekday: Weekday;
  /** Minutes since local midnight (0..1439). */
  minutes: number;
  /** Seconds within the minute (0..59). */
  seconds: number;
};

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** Index by `Date#getUTCDay()` (0 = Sunday). */
const WEEKDAYS_BY_UTC_DAY: readonly Weekday[] = [
  "sun",
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
];

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

type Wall = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: Weekday;
};

function wall(instant: Date, timeZone: string): Wall {
  const p: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const part of formatter(timeZone).formatToParts(instant)) {
    if (part.type !== "literal") p[part.type] = part.value;
  }
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    // Some engines report midnight as "24" even with h23.
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    second: Number(p.second),
    weekday: (p.weekday ?? "").toLowerCase().slice(0, 3) as Weekday,
  };
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

function dateString(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** Wall clock in `timeZone` minus UTC, in ms, at `instant` (whole seconds). */
function offsetMs(instant: Date, timeZone: string): number {
  const w = wall(instant, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  const truncated = Math.floor(instant.getTime() / 1000) * 1000;
  return asUtc - truncated;
}

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM = /^(\d{2}):(\d{2})$/;

function parseLocalDate(localDate: string): [number, number, number] {
  const m = LOCAL_DATE.exec(localDate);
  if (!m) throw new Error(`Invalid local date: ${localDate}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new Error(`Invalid local date: ${localDate}`);
  }
  return [y, mo, d];
}

function parseHhmm(hhmm: string): [number, number] {
  const m = HHMM.exec(hhmm);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
    throw new Error(`Invalid local time: ${hhmm}`);
  }
  return [Number(m[1]), Number(m[2])];
}

/** The local date, weekday, minutes since midnight and seconds at `instant`. */
export function localParts(instant: Date, timeZone: string): LocalParts {
  const w = wall(instant, timeZone);
  return {
    date: dateString(w.year, w.month, w.day),
    weekday: w.weekday,
    minutes: w.hour * 60 + w.minute,
    seconds: w.second,
  };
}

/** The weekday of a `YYYY-MM-DD` calendar date (zone-independent). */
export function weekdayOf(localDate: string): Weekday {
  const [y, mo, d] = parseLocalDate(localDate);
  return WEEKDAYS_BY_UTC_DAY[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
}

/**
 * Calendar arithmetic on a `YYYY-MM-DD` string: `n` days later (or earlier
 * when negative). Never adds 24-hour multiples to a zoned instant.
 */
export function addLocalDays(localDate: string, n: number): string {
  const [y, mo, d] = parseLocalDate(localDate);
  const shifted = new Date(Date.UTC(y, mo - 1, d + n));
  return dateString(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
}

/**
 * The instant at which the wall clock in `timeZone` reads `hhmm` on
 * `localDate`.
 *
 * - The offset guess is applied twice, so a DST boundary between the naive
 *   UTC guess and the real instant still resolves to the right offset.
 * - Spring-forward gap (the wall time does not exist): returns the first valid
 *   instant after the gap, i.e. the transition instant itself.
 * - Fall-back overlap (the wall time occurs twice): returns the earlier one.
 */
export function zonedInstant(
  localDate: string,
  hhmm: string,
  timeZone: string,
): Date {
  const [y, mo, d] = parseLocalDate(localDate);
  const [h, mi] = parseHhmm(hhmm);
  const guess = Date.UTC(y, mo - 1, d, h, mi);

  const first = offsetMs(new Date(guess), timeZone);
  const second = offsetMs(new Date(guess - first), timeZone);
  const candidates = new Set<number>([
    first,
    second,
    offsetMs(new Date(guess - DAY_MS), timeZone),
    offsetMs(new Date(guess + DAY_MS), timeZone),
  ]);

  const matches = (t: number): boolean => {
    const w = wall(new Date(t), timeZone);
    return (
      w.year === y &&
      w.month === mo &&
      w.day === d &&
      w.hour === h &&
      w.minute === mi
    );
  };

  const valid = [...candidates]
    .map((o) => guess - o)
    .filter(matches)
    .sort((a, b) => a - b);
  if (valid.length > 0) return new Date(valid[0]);

  // A gap: find the transition between the two surrounding offsets. Before it
  // the wall clock reads earlier than requested; from it on, later.
  const times = [...candidates].map((o) => guess - o);
  let lo = Math.min(...times);
  let hi = Math.max(...times);
  const before = (t: number): boolean => {
    const w = wall(new Date(t), timeZone);
    const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
    return asUtc < guess;
  };
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2000) * 1000;
    if (mid <= lo) break;
    if (before(mid)) lo = mid;
    else hi = mid;
  }
  // Transitions happen on whole minutes.
  return new Date(Math.ceil(hi / MINUTE_MS) * MINUTE_MS);
}

/**
 * `instant` as local ISO 8601 in `timeZone` with seconds and a numeric
 * offset, e.g. `2026-11-17T18:00:00-07:00`. Never `Z` (UTC gives `+00:00`).
 */
export function isoWithOffset(instant: Date, timeZone: string): string {
  const w = wall(instant, timeZone);
  const offsetMinutes = Math.round(offsetMs(instant, timeZone) / MINUTE_MS);
  const sign = offsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(offsetMinutes);
  return (
    `${dateString(w.year, w.month, w.day)}T${pad(w.hour)}:${pad(w.minute)}:${pad(w.second)}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}
