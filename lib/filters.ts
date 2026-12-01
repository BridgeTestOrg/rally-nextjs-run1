/**
 * Court-finder filters: the URL query contract (`?state=&day=&time=&lights=1&parking=1`).
 *
 * Pure and client-safe: no `server-only`, no clock, no court data.
 */

export type StateFilter = "all" | "CO" | "CA" | "NJ";
export type DayFilter = "today" | "tomorrow" | "sat";
export type TimeFilter = "any" | "am" | "pm" | "eve";

export type Filters = {
  state: StateFilter;
  day: DayFilter;
  time: TimeFilter;
  lights: boolean;
  parking: boolean;
};

export const DEFAULT_FILTERS: Readonly<Filters> = Object.freeze({
  state: "all",
  day: "today",
  time: "any",
  lights: false,
  parking: false,
});

const STATES: readonly StateFilter[] = ["all", "CO", "CA", "NJ"];
const DAYS: readonly DayFilter[] = ["today", "tomorrow", "sat"];
const TIMES: readonly TimeFilter[] = ["any", "am", "pm", "eve"];

type ParamSource =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

function first(params: ParamSource, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  if (!Object.prototype.hasOwnProperty.call(params, key)) return undefined;
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function oneOf<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  return (allowed as readonly string[]).includes(value ?? "")
    ? (value as T)
    : fallback;
}

/**
 * Parse finder filters from a `URLSearchParams` or a resolved Next.js
 * `searchParams` record. Repeated keys use the first value; each option is
 * validated on its own and falls back to its default. `lights` and `parking`
 * are true only for the exact value `"1"`.
 */
export function parseFilters(params: ParamSource): Filters {
  return {
    state: oneOf(first(params, "state"), STATES, DEFAULT_FILTERS.state),
    day: oneOf(first(params, "day"), DAYS, DEFAULT_FILTERS.day),
    time: oneOf(first(params, "time"), TIMES, DEFAULT_FILTERS.time),
    lights: first(params, "lights") === "1",
    parking: first(params, "parking") === "1",
  };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Whether a local `HH:MM` start falls in a time bucket: `am` before 12:00,
 * `pm` 12:00 through 16:59, `eve` 17:00 or later, `any` everything.
 */
export function inTimeBucket(hhmm: string, time: TimeFilter): boolean {
  if (time === "any") return true;
  const minutes = toMinutes(hhmm);
  if (time === "am") return minutes < 12 * 60;
  if (time === "pm") return minutes >= 12 * 60 && minutes < 17 * 60;
  return minutes >= 17 * 60;
}
