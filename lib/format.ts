/**
 * Local-time formatters that follow `content.formats`.
 *
 * Every function takes an explicit IANA `timeZone`; none of them reads the
 * process or browser zone. Output is composed from `formatToParts()` so the
 * separator is always a plain ASCII space (browsers' ICU may emit U+202F
 * before AM/PM) and the day period is lower-case.
 */

type Parts = Partial<Record<Intl.DateTimeFormatPartTypes, string>>;

function parts(
  instant: Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): Parts {
  const result: Parts = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone,
    ...options,
  }).formatToParts(instant)) {
    if (part.type !== "literal") result[part.type] = part.value;
  }
  return result;
}

/** "6:00 pm": 12-hour, no leading zero, two-digit minutes, lower-case period. */
export function time(instant: Date, timeZone: string): string {
  const p = parts(instant, timeZone, {
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  });
  return `${p.hour}:${p.minute} ${(p.dayPeriod ?? "").toLowerCase()}`;
}

/** "10 pm": 12-hour, hour only, lower-case period. */
export function hour(instant: Date, timeZone: string): string {
  const p = parts(instant, timeZone, { hour: "numeric", hourCycle: "h12" });
  return `${p.hour} ${(p.dayPeriod ?? "").toLowerCase()}`;
}

/** "2 Nov": day without a leading zero, then the three-letter month. */
export function date(instant: Date, timeZone: string): string {
  const p = parts(instant, timeZone, { day: "numeric", month: "short" });
  return `${p.day} ${p.month}`;
}

/** "Saturday": the full weekday name. */
export function weekday(instant: Date, timeZone: string): string {
  const p = parts(instant, timeZone, { weekday: "long" });
  return `${p.weekday}`;
}
