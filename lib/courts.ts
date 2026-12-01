import "server-only";

/**
 * The six-court data source. The only importer of `data/courts.json`.
 *
 * The file is a static module import (a predictable read under Cache
 * Components, so no `connection()` is needed) and is shape-checked once at
 * module load: a malformed file throws here, naming the problem. Client code
 * may only `import type` from this module.
 */
import rawCourts from "@/data/courts.json";
import { inTimeBucket, type DayFilter, type Filters } from "@/lib/filters";
import {
  OPENING_HOURS,
  WEEKDAYS,
  closureOn,
  hours,
  openNow,
  slotsFor,
  status,
  targetDate,
  toMinutes,
  type Court,
  type CourtState,
  type Hours,
  type Slot,
} from "@/lib/schedule";
import { localParts } from "@/lib/zoned";

export type { Court } from "@/lib/schedule";

export type OpeningHoursBlock = { withLights: Hours; withoutLights: Hours };

/** A finder row (ticket 4 renders these). */
export type CourtRow = {
  id: string;
  name: string;
  city: string;
  state: CourtState;
  timeZone: string;
  courts: number;
  lights: boolean;
  parking: boolean;
  closed: boolean;
  statusText: string;
  /** The closure reason for the row's target date, or `null`. */
  closedReason: string | null;
  slots: Slot[];
};

/** One `GET /api/courts` entry, exactly as documented in the brief. */
export type CourtsApiEntry = {
  id: string;
  name: string;
  city: string;
  state: CourtState;
  timezone: string;
  courts: number;
  lights: boolean;
  parking: boolean;
  openNow: boolean;
  status: string;
  /** Today's closure reason, or `null`. */
  closedReason: string | null;
  slots: { today: string[]; tomorrow: string[]; sat: string[] };
};

export type CourtsData = { openingHours: OpeningHoursBlock; courts: Court[] };

/** The supported launch cities and their states. */
export const CITY_STATES: Readonly<Record<string, CourtState>> = Object.freeze({
  "Highlands Ranch": "CO",
  "Santa Monica": "CA",
  Hoboken: "NJ",
});

export const COURT_COUNT = 6;

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

function fail(message: string): never {
  throw new Error(`data/courts.json: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = LOCAL_DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === mo - 1 &&
    check.getUTCDate() === d
  );
}

function isTimeZone(value: unknown): value is string {
  if (!nonEmptyString(value)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function checkHours(value: unknown, key: keyof OpeningHoursBlock): Hours {
  const expected = OPENING_HOURS[key];
  if (
    !isRecord(value) ||
    value.open !== expected.open ||
    value.close !== expected.close
  ) {
    fail(
      `openingHours.${key} must be ${expected.open}-${expected.close} (the schedule rule in lib/schedule.ts)`,
    );
  }
  return { open: expected.open, close: expected.close };
}

function checkCourt(value: unknown, index: number): Court {
  if (!isRecord(value)) fail(`courts[${index}] must be an object`);
  const label = nonEmptyString(value.id) ? value.id : `courts[${index}]`;
  const where = (field: string) => `${label}: ${field}`;

  for (const field of ["id", "name", "city"] as const) {
    if (!nonEmptyString(value[field])) fail(where(`${field} must be a non-empty string`));
  }
  const city = value.city as string;
  const state = CITY_STATES[city];
  if (!state) fail(where(`unsupported city ${JSON.stringify(city)}`));
  if (value.state !== state) fail(where(`state must be ${state} for ${city}`));
  if (!isTimeZone(value.timezone)) fail(where("timezone must be an IANA time zone"));
  if (typeof value.lat !== "number" || !Number.isFinite(value.lat) || Math.abs(value.lat) > 90) {
    fail(where("lat must be a finite number in [-90, 90]"));
  }
  if (typeof value.lon !== "number" || !Number.isFinite(value.lon) || Math.abs(value.lon) > 180) {
    fail(where("lon must be a finite number in [-180, 180]"));
  }
  if (typeof value.courts !== "number" || !Number.isInteger(value.courts) || value.courts < 1) {
    fail(where("courts must be a positive integer"));
  }
  if (typeof value.lights !== "boolean") fail(where("lights must be a boolean"));
  if (typeof value.parking !== "boolean") fail(where("parking must be a boolean"));

  const { open, close } = hours({ lights: value.lights });
  const slots = value.slots;
  if (!isRecord(slots)) fail(where("slots must be an object keyed mon..sun"));
  const checkedSlots = {} as Court["slots"];
  for (const day of WEEKDAYS) {
    const starts = slots[day];
    if (!Array.isArray(starts)) fail(where(`slots.${day} must be an array`));
    for (const start of starts) {
      if (typeof start !== "string" || !HHMM.test(start)) {
        fail(where(`slots.${day} has malformed start ${JSON.stringify(start)} (expected HH:MM)`));
      }
      const minutes = toMinutes(start);
      if (minutes < toMinutes(open) || minutes >= toMinutes(close)) {
        fail(where(`slots.${day} start ${start} is outside opening hours ${open}-${close}`));
      }
    }
    checkedSlots[day] = [...(starts as string[])];
  }
  for (const key of Object.keys(slots)) {
    if (!(WEEKDAYS as readonly string[]).includes(key)) fail(where(`slots has unknown day ${key}`));
  }

  if (!Array.isArray(value.closures)) fail(where("closures must be an array"));
  const closures = value.closures.map((closure, i) => {
    if (!isRecord(closure) || !isCalendarDate(closure.date) || !nonEmptyString(closure.reason)) {
      fail(where(`closures[${i}] must be { date: YYYY-MM-DD, reason: string }`));
    }
    return { date: closure.date, reason: closure.reason };
  });

  return {
    id: value.id as string,
    name: value.name as string,
    city,
    state,
    timezone: value.timezone,
    lat: value.lat,
    lon: value.lon,
    courts: value.courts,
    lights: value.lights,
    parking: value.parking,
    slots: checkedSlots,
    closures,
  };
}

/**
 * Shape-check the raw court file. Throws an `Error` naming the court and
 * field (and weekday, for slots) on the first problem.
 */
export function validateCourtsData(raw: unknown): CourtsData {
  if (!isRecord(raw)) fail("top level must be an object");
  if (!isRecord(raw.openingHours)) fail("openingHours must be an object");
  const openingHours = {
    withLights: checkHours(raw.openingHours.withLights, "withLights"),
    withoutLights: checkHours(raw.openingHours.withoutLights, "withoutLights"),
  };
  if (!Array.isArray(raw.courts)) fail("courts must be an array");
  if (raw.courts.length !== COURT_COUNT) {
    fail(`expected ${COURT_COUNT} courts, found ${raw.courts.length}`);
  }
  const courts = raw.courts.map(checkCourt);
  const seen = new Set<string>();
  for (const court of courts) {
    if (seen.has(court.id)) fail(`duplicate court id ${court.id}`);
    seen.add(court.id);
  }
  for (const state of Object.values(CITY_STATES)) {
    if (!courts.some((c) => c.state === state)) fail(`no court in ${state}`);
  }
  return { openingHours, courts };
}

const DATA = validateCourtsData(rawCourts);

/** The validated `openingHours` block (informational; `lib/schedule.ts` is the rule). */
export const openingHours: Readonly<OpeningHoursBlock> = DATA.openingHours;

/** Every court, in file order. */
export function getCourts(): Court[] {
  return DATA.courts;
}

function matches(court: Court, filters: Filters): boolean {
  if (filters.state !== "all" && court.state !== filters.state) return false;
  if (filters.lights && !court.lights) return false;
  if (filters.parking && !court.parking) return false;
  return true;
}

/**
 * Finder rows. Filters by state, lights and parking; keeps a row that is
 * closed on the target day (with no slots); otherwise narrows slots by the
 * time bucket and drops a court with none left. File order. `count` is the
 * number of returned rows that are not closed.
 */
export function queryCourts(
  filters: Filters,
  instant: Date,
): { rows: CourtRow[]; count: number } {
  const rows: CourtRow[] = [];
  for (const court of getCourts()) {
    if (!matches(court, filters)) continue;
    const st = status(court, filters.day, instant);
    const slots = st.closed
      ? []
      : slotsFor(court, filters.day, instant).filter((s) =>
          inTimeBucket(s.hhmm, filters.time),
        );
    if (!st.closed && slots.length === 0) continue;
    rows.push({
      id: court.id,
      name: court.name,
      city: court.city,
      state: court.state,
      timeZone: court.timezone,
      courts: court.courts,
      lights: court.lights,
      parking: court.parking,
      closed: st.closed,
      statusText: st.statusText,
      closedReason: st.closedReason,
      slots,
    });
  }
  return { rows, count: rows.filter((r) => !r.closed).length };
}

const API_DAYS: readonly DayFilter[] = ["today", "tomorrow", "sat"];

/**
 * `GET /api/courts`: one entry per court matching state, lights and parking,
 * in file order, never dropped for having no slots. `filters.day` does not
 * change the response. Status, `openNow` and `closedReason` are for local
 * today; each slots key is narrowed by the time bucket, and is `[]` on a
 * closure date or when its date is today and the court is closed now.
 */
export function courtsApi(filters: Filters, instant: Date): CourtsApiEntry[] {
  return getCourts()
    .filter((court) => matches(court, filters))
    .map((court) => {
      const today = localParts(instant, court.timezone).date;
      const now = status(court, "today", instant);
      const slots = {} as CourtsApiEntry["slots"];
      for (const day of API_DAYS) {
        const closedNow = now.closed && targetDate(day, court, instant) === today;
        slots[day] = closedNow
          ? []
          : slotsFor(court, day, instant)
              .filter((s) => inTimeBucket(s.hhmm, filters.time))
              .map((s) => s.hhmm);
      }
      return {
        id: court.id,
        name: court.name,
        city: court.city,
        state: court.state,
        timezone: court.timezone,
        courts: court.courts,
        lights: court.lights,
        parking: court.parking,
        openNow: openNow(court, instant),
        status: now.statusText,
        closedReason: closureOn(court, today)?.reason ?? null,
        slots,
      };
    });
}
