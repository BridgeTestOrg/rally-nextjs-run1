import type { DatabaseSync } from "node:sqlite";
import { content } from "@/lib/content";
import { getDb } from "@/lib/db";
import { date } from "@/lib/format";

/**
 * The waitlist domain: allow-lists, validation, the public action state and
 * the atomic, idempotent `join()`.
 *
 * This module never reads the clock: `join()` takes the instant from its
 * caller (the server action passes `now()` from `lib/clock.ts`). Client
 * components may import its types only (`import type`), never its values,
 * because it reaches `node:sqlite` through `lib/db.ts`.
 */

export const CITIES = ["highlands-ranch", "santa-monica", "hoboken"] as const;
export const LEVELS = ["new", "mid", "pro"] as const;

export type City = (typeof CITIES)[number];
export type Level = (typeof LEVELS)[number];

/** Each launch city's IANA zone, for showing the stored join date locally. */
export const CITY_TIME_ZONE: Readonly<Record<City, string>> = {
  "highlands-ranch": "America/Denver",
  "santa-monica": "America/Los_Angeles",
  hoboken: "America/New_York",
};

export type WaitlistField = "email" | "city" | "level";

/** The raw text the visitor sent, kept so the form can show it again. */
export type WaitlistValues = Record<WaitlistField, string>;

export type FieldErrors = Partial<Record<WaitlistField, string>>;

/** What the server action returns and the form renders. */
export type WaitlistState =
  | { status: "idle" }
  | {
      status: "error";
      fieldErrors: FieldErrors;
      values: WaitlistValues;
      serverError?: string;
    }
  | { status: "joined"; email: string; cityLabel: string; place: number }
  | { status: "duplicate"; email: string; cityLabel: string; date: string };

export type WaitlistEntry = { email: string; city: City; level: Level };

export type ValidationResult =
  | { ok: true; value: WaitlistEntry }
  | { ok: false; fieldErrors: FieldErrors; values: WaitlistValues };

export type JoinResult =
  | { kind: "joined"; city: City; place: number }
  | { kind: "duplicate"; city: City; createdAt: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX_LENGTH = 254;

export function isCity(value: string): value is City {
  return (CITIES as readonly string[]).includes(value);
}

export function isLevel(value: string): value is Level {
  return (LEVELS as readonly string[]).includes(value);
}

type Input = FormData | Record<string, unknown>;

function text(input: Input, name: WaitlistField): string {
  const value =
    input instanceof FormData
      ? input.get(name)
      : Object.prototype.hasOwnProperty.call(input, name)
        ? input[name]
        : undefined;
  // A missing field or a non-string (a File, a number) counts as empty text.
  return typeof value === "string" ? value : "";
}

/** The submitted `email`, `city` and `level`, exactly as sent (missing → ""). */
export function readValues(input: Input): WaitlistValues {
  return {
    email: text(input, "email"),
    city: text(input, "city"),
    level: text(input, "level"),
  };
}

/**
 * Validate untrusted input. Returns every applicable error, with the raw
 * values, or the trimmed email and the narrowed city and level. Missing
 * choices are errors, never defaulted.
 */
export function validate(input: Input): ValidationResult {
  const values = readValues(input);
  const errors = content.waitlist.errors;
  const fieldErrors: FieldErrors = {};

  const email = values.email.trim();
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL.test(email)) {
    fieldErrors.email = errors.email;
  }
  if (!isCity(values.city)) fieldErrors.city = errors.city;
  if (!isLevel(values.level)) fieldErrors.level = errors.level;

  if (fieldErrors.email || !isCity(values.city) || !isLevel(values.level)) {
    return { ok: false, fieldErrors, values };
  }
  return { ok: true, value: { email, city: values.city, level: values.level } };
}

/** Insert-or-detect-conflict: returns a row only for the request that inserted. */
export const INSERT_SQL =
  "INSERT INTO waitlist (email, city, level, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING RETURNING created_at";

/** The joiner's place: how many sign-ups their city has, theirs included. */
export const PLACE_SQL = "SELECT COUNT(*) AS place FROM waitlist WHERE city = ?";

/** The original row for an email that is already on the list. */
export const EXISTING_SQL = "SELECT city, created_at FROM waitlist WHERE email = ?";

function rollbackQuietly(db: DatabaseSync): void {
  try {
    db.exec("ROLLBACK");
  } catch {
    // Keep the original failure.
  }
}

/**
 * Add an entry to the waitlist, once per email.
 *
 * Stores `email.trim().toLowerCase()` and `instant.toISOString()`. In one
 * `BEGIN IMMEDIATE` transaction it inserts first (no read-before-write); if
 * the insert returned a row it counts the city's sign-ups for the place,
 * otherwise it reads the original row. A duplicate never overwrites the
 * stored city, level or timestamp. On failure it rolls back and rethrows.
 */
export function join(
  entry: WaitlistEntry,
  instant: Date,
  db: DatabaseSync = getDb(),
): JoinResult {
  const email = entry.email.trim().toLowerCase();
  const createdAt = instant.toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    let result: JoinResult;
    const inserted = db.prepare(INSERT_SQL).get(email, entry.city, entry.level, createdAt);
    if (inserted) {
      const row = db.prepare(PLACE_SQL).get(entry.city) as { place: number };
      result = { kind: "joined", city: entry.city, place: Number(row.place) };
    } else {
      const existing = db.prepare(EXISTING_SQL).get(email) as
        | { city: string; created_at: string }
        | undefined;
      if (!existing || !isCity(existing.city)) {
        throw new Error("waitlist: conflicting row is missing or invalid");
      }
      result = { kind: "duplicate", city: existing.city, createdAt: existing.created_at };
    }
    db.exec("COMMIT");
    return result;
  } catch (error) {
    rollbackQuietly(db);
    throw error;
  }
}

/**
 * Map a join outcome to the submitter's result state. City label and date
 * come from the outcome's city, which for a duplicate is the STORED city,
 * and the date is shown in that city's time zone. `email` is the validated
 * address the visitor just submitted, never one read from storage.
 */
export function resultState(email: string, outcome: JoinResult): WaitlistState {
  const cityLabel = content.waitlist.cities[outcome.city];
  if (outcome.kind === "joined") {
    return { status: "joined", email, cityLabel, place: outcome.place };
  }
  return {
    status: "duplicate",
    email,
    cityLabel,
    date: date(new Date(outcome.createdAt), CITY_TIME_ZONE[outcome.city]),
  };
}
