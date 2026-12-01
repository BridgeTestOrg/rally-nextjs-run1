import "server-only";

/**
 * Live conditions: one entry per launch city (CO, CA, NJ), each with its next
 * open slot and the forecast for that slot's hour.
 *
 * The three cities load concurrently and each is isolated: a failure,
 * timeout or uncovered slot in one city makes only that city unavailable,
 * and the returned promise never rejects for a weather reason.
 */
import { getCourts } from "@/lib/courts";
import { nextOpenForCity, type CourtState, type NextOpen } from "@/lib/schedule";
import { verdict, type Verdict } from "@/lib/verdict";
import { failureCategory, getForecast } from "@/lib/weather";
import { isoWithOffset } from "@/lib/zoned";

export type ConditionsEntry = {
  city: string;
  state: CourtState;
  available: boolean;
  nextOpen: NextOpen | null;
  tempF: number | null;
  windMph: number | null;
  rainPct: number | null;
  verdict: Verdict | null;
  /** When the forecast was fetched, ISO with the city's offset. */
  updatedAt: string | null;
  /** The city's IANA time zone. */
  timeZone: string;
  /** This attempt's instant, ISO with the city's offset. */
  checkedAt: string;
};

/** The launch cities, in response order. */
export const CITIES: readonly { city: string; state: CourtState }[] = [
  { city: "Highlands Ranch", state: "CO" },
  { city: "Santa Monica", state: "CA" },
  { city: "Hoboken", state: "NJ" },
];

async function cityConditions(
  city: string,
  state: CourtState,
  instant: Date,
): Promise<ConditionsEntry> {
  const courts = getCourts().filter((c) => c.city === city);
  if (courts.length === 0) throw new Error(`No courts for ${city}`);
  const timeZone = courts[0].timezone;
  const nextOpen = nextOpenForCity(courts, instant);
  const unavailable: ConditionsEntry = {
    city,
    state,
    available: false,
    nextOpen,
    tempF: null,
    windMph: null,
    rainPct: null,
    verdict: null,
    updatedAt: null,
    timeZone,
    checkedAt: isoWithOffset(instant, timeZone),
  };
  if (!nextOpen) return unavailable;

  try {
    const court = courts.find((c) => c.id === nextOpen.courtId);
    if (!court) throw new Error("next open court not found");
    const forecast = await getForecast(state, court.lat, court.lon, instant);
    const slotStart = Date.parse(nextOpen.time);
    const period = forecast.periods.find(
      (p) => Date.parse(p.start) <= slotStart && slotStart < Date.parse(p.end),
    );
    // A slot outside the forecast's coverage is a normal unavailable result.
    if (!period) return unavailable;
    return {
      ...unavailable,
      available: true,
      tempF: period.tempF,
      windMph: period.windMph,
      rainPct: period.rainPct,
      verdict: verdict(period),
      updatedAt: isoWithOffset(new Date(forecast.fetchedAt), timeZone),
    };
  } catch (error) {
    // Safe fields only: never the upstream URL, body or message.
    console.error("[conditions] weather unavailable", {
      city,
      category: failureCategory(error),
    });
    return unavailable;
  }
}

/** Conditions for CO, CA and NJ at `instant`, fetched concurrently. */
export function getConditions(instant: Date): Promise<ConditionsEntry[]> {
  return Promise.all(CITIES.map(({ city, state }) => cityConditions(city, state, instant)));
}
