/**
 * Pure wording helpers for the Live section. They take the instant as an
 * argument and never read the clock or load weather, so unit tests can drive
 * them with a fixed instant and explicit time zones.
 */
import type { ConditionsEntry } from "@/lib/conditions";
import { content, fill } from "@/lib/content";
import { time, weekday } from "@/lib/format";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/**
 * The local calendar date of `instant` in `timeZone`, as a UTC-midnight day
 * number. Built from `formatToParts`, so it never depends on the server's TZ.
 */
function localDay(instant: Date, timeZone: string): number {
  const values: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const part of new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant)) {
    values[part.type] = part.value;
  }
  return (
    Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)) /
    DAY_MS
  );
}

/**
 * The next-open line for a city: today, tomorrow or a later weekday, decided
 * by whole local calendar dates in the city's zone (DST-safe), or the no-slot
 * wording when there is no open slot in the coming week.
 */
export function nextOpenText(
  nextOpen: ConditionsEntry["nextOpen"],
  timeZone: string,
  instant: Date,
): string {
  const { live } = content;
  if (nextOpen === null) return live.noOpenSlot;

  const slot = new Date(nextOpen.time);
  const court = nextOpen.courtName;
  const slotTime = time(slot, timeZone);
  const days = localDay(slot, timeZone) - localDay(instant, timeZone);

  if (days <= 0) return fill(live.nextOpen, { court, time: slotTime });
  if (days === 1) return fill(live.nextOpenTomorrow, { court, time: slotTime });
  return fill(live.nextOpenLater, {
    court,
    weekday: weekday(slot, timeZone),
    time: slotTime,
  });
}

function ageMinutes(instant: Date, at: number): number {
  return Math.max(0, Math.floor((instant.getTime() - at) / MINUTE_MS));
}

/**
 * The freshness stamp under the cards.
 *
 * - Some city available: the age of the **oldest** forecast among available
 *   cities; 0 minutes reads "updated just now".
 * - No city available: the age of the **newest** check. With no entries at
 *   all (the conditions call rejected) the check time is `instant`.
 */
export function stampText(
  entries: readonly ConditionsEntry[],
  instant: Date,
): string {
  const { live } = content;
  // The data layer sets updatedAt on every available entry. An available
  // entry without one breaks that contract; it is left out of the age rather
  // than treated as a fresh fetch, and never throws inside the render.
  const fetched = entries.flatMap((entry) =>
    entry.available && entry.updatedAt !== null ? [Date.parse(entry.updatedAt)] : [],
  );

  if (fetched.length > 0) {
    const age = ageMinutes(instant, Math.min(...fetched));
    return age === 0 ? live.stampJustNow : fill(live.stamp, { minutes: age });
  }

  const newest =
    entries.length === 0
      ? instant.getTime()
      : Math.max(...entries.map((entry) => Date.parse(entry.checkedAt)));
  return fill(live.stampDown, { minutes: ageMinutes(instant, newest) });
}
