/** Playability verdict for one forecast hour. Pure and client-safe. */

export type Verdict = "playable" | "breezy" | "not_today";

export type VerdictInput = { tempF: number; windMph: number; rainPct: number };

/**
 * - `not_today` when wind is 18 mph or more, rain is 60% or more, or it is
 *   under 40 °F;
 * - otherwise `playable` when wind is under 12 mph and rain under 30%;
 * - otherwise `breezy`.
 */
export function verdict({ tempF, windMph, rainPct }: VerdictInput): Verdict {
  if (windMph >= 18 || rainPct >= 60 || tempF < 40) return "not_today";
  if (windMph < 12 && rainPct < 30) return "playable";
  return "breezy";
}
