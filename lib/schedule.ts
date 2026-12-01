/**
 * Court-local scheduling: opening hours, closures, target days, slots, open
 * now, status copy and the next open slot in a city.
 *
 * Pure and client-safe (no `server-only`, no court data, no clock reads):
 * every function takes the instant explicitly and works in the court's own
 * time zone. This module owns the canonical opening-hour ranges;
 * `lib/courts.ts` checks the data file against them at load.
 */
import { content, fill } from "@/lib/content";
import type { DayFilter } from "@/lib/filters";
import { hour, weekday } from "@/lib/format";
import {
  addLocalDays,
  isoWithOffset,
  localParts,
  weekdayOf,
  zonedInstant,
  type Weekday,
} from "@/lib/zoned";

export type { Weekday } from "@/lib/zoned";
export type CourtState = "CO" | "CA" | "NJ";

export type Closure = { date: string; reason: string };

/** One court, as stored in `data/courts.json` (note the lower-case `timezone`). */
export type Court = {
  id: string;
  name: string;
  city: string;
  state: CourtState;
  timezone: string;
  lat: number;
  lon: number;
  courts: number;
  lights: boolean;
  parking: boolean;
  slots: Record<Weekday, string[]>;
  closures: Closure[];
};

export type Hours = { open: string; close: string };

export const WEEKDAYS: readonly Weekday[] = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
];

/** The one opening-hours rule, in each court's local time. */
export const OPENING_HOURS: Readonly<{
  withLights: Readonly<Hours>;
  withoutLights: Readonly<Hours>;
}> = Object.freeze({
  withLights: Object.freeze({ open: "07:00", close: "22:00" }),
  withoutLights: Object.freeze({ open: "07:00", close: "19:00" }),
});

export type Slot = { hhmm: string; at: string };

export type CourtStatus = {
  closed: boolean;
  statusText: string;
  closedReason: string | null;
};

export type NextOpen = { courtId: string; courtName: string; time: string };

/** How far ahead `nextOpenForCity` looks, in local days after today. */
export const NEXT_OPEN_HORIZON_DAYS = 7;

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Opening hours for a court: 07:00-22:00 with lights, 07:00-19:00 without. */
export function hours(court: Pick<Court, "lights">): Hours {
  const h = court.lights ? OPENING_HOURS.withLights : OPENING_HOURS.withoutLights;
  return { open: h.open, close: h.close };
}

/** The closure on a local `YYYY-MM-DD`, or `undefined`. */
export function closureOn(
  court: Pick<Court, "closures">,
  localDate: string,
): Closure | undefined {
  return court.closures.find((c) => c.date === localDate);
}

/**
 * The court-local date a day filter refers to: `today`, `tomorrow` (+1
 * calendar day) or `sat` (the coming Saturday, or today when today is
 * Saturday locally).
 */
export function targetDate(
  day: DayFilter,
  court: Pick<Court, "timezone">,
  instant: Date,
): string {
  const today = localParts(instant, court.timezone).date;
  if (day === "today") return today;
  if (day === "tomorrow") return addLocalDays(today, 1);
  const index = WEEKDAYS.indexOf(weekdayOf(today));
  return addLocalDays(today, (WEEKDAYS.indexOf("sat") - index + 7) % 7);
}

function slotsOnDate(
  court: Court,
  localDate: string,
  instant: Date,
  isToday: boolean,
): { hhmm: string; at: Date }[] {
  if (closureOn(court, localDate)) return [];
  const starts = court.slots[weekdayOf(localDate)] ?? [];
  const result: { hhmm: string; at: Date }[] = [];
  for (const hhmm of starts) {
    const at = zonedInstant(localDate, hhmm, court.timezone);
    if (isToday && at.getTime() <= instant.getTime()) continue;
    result.push({ hhmm, at });
  }
  return result;
}

/**
 * The open slots for a day filter. `[]` on a closure date. When the target
 * is the court's local today, only slots starting strictly after `instant`.
 */
export function slotsFor(court: Court, day: DayFilter, instant: Date): Slot[] {
  const target = targetDate(day, court, instant);
  const today = localParts(instant, court.timezone).date;
  return slotsOnDate(court, target, instant, target === today).map((s) => ({
    hhmm: s.hhmm,
    at: isoWithOffset(s.at, court.timezone),
  }));
}

/** Open from opening (inclusive) to closing (exclusive), and not closed today. */
export function openNow(court: Court, instant: Date): boolean {
  const local = localParts(instant, court.timezone);
  if (closureOn(court, local.date)) return false;
  const { open, close } = hours(court);
  return local.minutes >= toMinutes(open) && local.minutes < toMinutes(close);
}

/** Status copy for a day filter, from `content.finder`. */
export function status(court: Court, day: DayFilter, instant: Date): CourtStatus {
  const copy = content.finder;
  const tz = court.timezone;
  const target = targetDate(day, court, instant);
  const closure = closureOn(court, target);
  if (closure) {
    return {
      closed: true,
      statusText: fill(copy.statusClosure, {
        dayName: weekday(zonedInstant(target, "12:00", tz), tz),
        reason: closure.reason,
      }),
      closedReason: closure.reason,
    };
  }

  const local = localParts(instant, tz);
  if (target === local.date) {
    const { open, close } = hours(court);
    if (local.minutes >= toMinutes(close)) {
      return { closed: true, statusText: copy.statusClosedNow, closedReason: null };
    }
    if (local.minutes < toMinutes(open)) {
      return { closed: false, statusText: copy.statusClosedNow, closedReason: null };
    }
    return {
      closed: false,
      statusText: fill(copy.statusOpenUntil, {
        time: hour(zonedInstant(target, close, tz), tz),
      }),
      closedReason: null,
    };
  }

  return {
    closed: false,
    statusText: court.lights
      ? copy.statusHoursWithLights
      : copy.statusHoursWithoutLights,
    closedReason: null,
  };
}

/**
 * The earliest slot strictly after `instant` across `courts`, scanning each
 * court's local days 0 through 7 and skipping closure dates. Ties go to the
 * first court in input order. `null` when there is none.
 */
export function nextOpenForCity(
  courts: readonly Court[],
  instant: Date,
): NextOpen | null {
  let best: { court: Court; at: Date } | null = null;
  for (const court of courts) {
    const today = localParts(instant, court.timezone).date;
    for (let offset = 0; offset <= NEXT_OPEN_HORIZON_DAYS; offset += 1) {
      const date = addLocalDays(today, offset);
      for (const slot of slotsOnDate(court, date, instant, true)) {
        if (!best || slot.at.getTime() < best.at.getTime()) {
          best = { court, at: slot.at };
        }
      }
    }
  }
  if (!best) return null;
  return {
    courtId: best.court.id,
    courtName: best.court.name,
    time: isoWithOffset(best.at, best.court.timezone),
  };
}
