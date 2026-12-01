import "server-only";

/**
 * National Weather Service client. The only module in the app that calls
 * `fetch`.
 *
 * - `fetchForecast` makes the two NWS calls (`/points`, then the returned
 *   `forecastHourly`) and validates the whole payload. It throws on any
 *   failure; it never caches.
 * - `getForecast` is the one loading interface `lib/conditions.ts` uses: a
 *   3 s budget per city and a success-only cache of up to 10 minutes.
 *
 * Cache: Approach A (`"use cache"` + `cacheLife`), selected by the RNX-9
 * production probe (`next build` + `next start` against the weather stub):
 * a thrown load is not cached, a success is reused, the build makes no
 * weather call, and each `next start` process has its own in-memory store.
 */
import { cacheLife } from "next/cache";
import { now } from "@/lib/clock";

export const USER_AGENT = "Rally test app (hello@example.com)";
export const DEFAULT_WEATHER_URL = "https://api.weather.gov";
export const CITY_BUDGET_MS = 3_000;
export const MAX_AGE_MS = 10 * 60 * 1000;

export type ForecastPeriod = {
  start: string;
  end: string;
  tempF: number;
  windMph: number;
  rainPct: number;
};

export type Forecast = { periods: ForecastPeriod[]; fetchedAt: string };

export type WeatherFailure =
  | "timeout"
  | "network"
  | "http"
  | "payload"
  | "config"
  | "unexpected";

/** A forecast failure with a safe category (no URL or body in the message). */
export class WeatherError extends Error {
  readonly category: WeatherFailure;

  constructor(category: WeatherFailure, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "WeatherError";
    this.category = category;
  }
}

/** The safe failure category of any error thrown while loading a forecast. */
export function failureCategory(error: unknown): WeatherFailure {
  if (error instanceof WeatherError) return error.category;
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return "timeout";
  }
  return "unexpected";
}

const ISO_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function payloadError(message: string): WeatherError {
  return new WeatherError("payload", `Malformed NWS payload: ${message}`);
}

/** Parse and check the configured weather origin (http/https, no credentials). */
function baseUrl(weatherUrl: string): URL {
  let url: URL;
  try {
    url = new URL(weatherUrl);
  } catch (cause) {
    throw new WeatherError("config", "WEATHER_URL is not a valid URL", { cause });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WeatherError("config", "WEATHER_URL must use http or https");
  }
  if (url.username || url.password) {
    throw new WeatherError("config", "WEATHER_URL must not embed credentials");
  }
  return url;
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

async function getJson(url: URL, signal: AbortSignal, step: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/geo+json" },
      signal,
      // A redirect could leave the configured origin: refuse it.
      redirect: "error",
    });
  } catch (cause) {
    if (isTimeout(cause) || signal.aborted) {
      throw new WeatherError("timeout", `NWS ${step} request timed out`, { cause });
    }
    throw new WeatherError("network", `NWS ${step} request failed`, { cause });
  }
  if (!response.ok) {
    // Drain nothing further; the status is all we report.
    throw new WeatherError("http", `NWS ${step} returned HTTP ${response.status}`);
  }
  try {
    return await response.json();
  } catch (cause) {
    if (isTimeout(cause) || signal.aborted) {
      throw new WeatherError("timeout", `NWS ${step} body timed out`, { cause });
    }
    throw new WeatherError("payload", `NWS ${step} body is not JSON`, { cause });
  }
}

function largestInteger(windSpeed: unknown): number {
  if (typeof windSpeed !== "string") throw payloadError("windSpeed must be a string");
  const numbers = windSpeed.match(/\d+/g);
  if (!numbers) throw payloadError("windSpeed has no number");
  return Math.max(...numbers.map(Number));
}

function rainPercent(pop: unknown): number {
  if (!isRecord(pop) || !("value" in pop)) {
    throw payloadError("probabilityOfPrecipitation.value is missing");
  }
  if (pop.value === null) return 0;
  if (typeof pop.value !== "number" || !Number.isFinite(pop.value) || pop.value < 0 || pop.value > 100) {
    throw payloadError("probabilityOfPrecipitation.value must be a percentage or null");
  }
  return pop.value;
}

/** Validate and normalize an NWS hourly forecast body. Throws on any problem. */
export function normalizeHourly(body: unknown): ForecastPeriod[] {
  if (!isRecord(body) || !isRecord(body.properties)) throw payloadError("properties missing");
  const periods = body.properties.periods;
  if (!Array.isArray(periods) || periods.length === 0) throw payloadError("no periods");
  let previousStart = -Infinity;
  return periods.map((period, i) => {
    if (!isRecord(period)) throw payloadError(`period ${i} is not an object`);
    const { startTime, endTime } = period;
    if (typeof startTime !== "string" || !ISO_WITH_OFFSET.test(startTime)) {
      throw payloadError(`period ${i} startTime is not ISO with an offset`);
    }
    if (typeof endTime !== "string" || !ISO_WITH_OFFSET.test(endTime)) {
      throw payloadError(`period ${i} endTime is not ISO with an offset`);
    }
    const start = Date.parse(startTime);
    const end = Date.parse(endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
      throw payloadError(`period ${i} has an invalid interval`);
    }
    if (start <= previousStart) throw payloadError(`period ${i} is out of order`);
    previousStart = start;
    if (period.temperatureUnit !== "F") throw payloadError(`period ${i} temperatureUnit is not F`);
    if (typeof period.temperature !== "number" || !Number.isFinite(period.temperature)) {
      throw payloadError(`period ${i} temperature is not a number`);
    }
    return {
      start: startTime,
      end: endTime,
      tempF: period.temperature,
      windMph: largestInteger(period.windSpeed),
      rainPct: rainPercent(period.probabilityOfPrecipitation),
    };
  });
}

/**
 * The two NWS calls for one point, sharing `signal`: `GET
 * {weatherUrl}/points/{lat},{lon}` (4 decimals), then the returned
 * `properties.forecastHourly`, which must be on the same origin. Returns the
 * validated, normalized periods; throws a `WeatherError` on any failure.
 */
export async function fetchForecast(
  lat: number,
  lon: number,
  weatherUrl: string,
  signal: AbortSignal,
): Promise<ForecastPeriod[]> {
  const base = baseUrl(weatherUrl);
  const prefix = base.pathname.replace(/\/+$/, "");
  const pointsUrl = new URL(`${prefix}/points/${lat.toFixed(4)},${lon.toFixed(4)}`, base.origin);

  const points = await getJson(pointsUrl, signal, "points");
  if (!isRecord(points) || !isRecord(points.properties) || typeof points.properties.forecastHourly !== "string") {
    throw payloadError("points.properties.forecastHourly missing");
  }
  let hourlyUrl: URL;
  try {
    hourlyUrl = new URL(points.properties.forecastHourly);
  } catch (cause) {
    throw new WeatherError("payload", "forecastHourly is not a URL", { cause });
  }
  if (hourlyUrl.origin !== base.origin || hourlyUrl.username || hourlyUrl.password) {
    throw new WeatherError("payload", "forecastHourly is not on the configured weather origin");
  }

  return normalizeHourly(await getJson(hourlyUrl, signal, "hourly"));
}

/**
 * One forecast load under a single 3 s budget covering both calls and their
 * bodies, stamped with `now()` after it fully validates.
 */
export async function loadForecast(lat: number, lon: number, weatherUrl: string): Promise<Forecast> {
  const periods = await fetchForecast(lat, lon, weatherUrl, AbortSignal.timeout(CITY_BUDGET_MS));
  return { periods, fetchedAt: now().toISOString() };
}

/**
 * Whether a forecast stamped `fetchedAt` may be used at `instant`: not more
 * than 10 minutes old (exactly 10 minutes is fresh) and not in the future.
 * An unparseable stamp is never fresh.
 */
export function isFresh(fetchedAt: string, instant: Date): boolean {
  const stamp = Date.parse(fetchedAt);
  if (!Number.isFinite(stamp)) return false;
  const age = instant.getTime() - stamp;
  return age >= 0 && age <= MAX_AGE_MS;
}

/** `WEATHER_URL`, read on the server outside any cached scope. */
export function weatherUrl(): string {
  const value = process.env.WEATHER_URL;
  return value === undefined || value === "" ? DEFAULT_WEATHER_URL : value;
}

/** The clock identity for cache keys: the `RALLY_NOW` string, or `'live'`. */
export function clockKey(): string {
  return process.env.RALLY_NOW || "live";
}

// ---------------------------------------------------------------------------
// Success-only cache (Approach A).
// ---------------------------------------------------------------------------

export const CACHE_LIFE = { stale: 60, revalidate: 300, expire: 600 } as const;

/**
 * Process-local side channel from the cached scope (same module instance):
 * the stamp of each fill and the category of each failed load, keyed by the
 * full cache identity. `"use cache"` serializes what crosses its boundary, so
 * a rethrown error loses its class and a returned value loses its identity;
 * these maps keep the two facts `getForecast` needs. They hold no forecast.
 */
const fills = new Map<string, string>();
const failures = new Map<string, WeatherFailure>();

function identityOf(cityKey: string, lat: number, lon: number, url: string, clock: string): string {
  return JSON.stringify([cityKey, lat, lon, url, clock]);
}

/**
 * The cached forecast load. The arguments are the cache key: the city, the
 * next open court's coordinates, the weather URL and the clock identity, so
 * a changed court or environment never reuses another forecast. Only a fully
 * validated success is returned (and cached); every failure throws, and a
 * thrown load is never cached.
 */
export async function getCachedForecast(
  cityKey: string,
  lat: number,
  lon: number,
  url: string,
  clock: string,
): Promise<Forecast> {
  "use cache";
  cacheLife(CACHE_LIFE);
  const identity = identityOf(cityKey, lat, lon, url, clock);
  try {
    const forecast = await loadForecast(lat, lon, url);
    fills.set(identity, forecast.fetchedAt);
    return forecast;
  } catch (error) {
    failures.set(identity, failureCategory(error));
    throw error;
  }
}

/**
 * The forecast for a city's next open court, reusing a fresh success for the
 * same city, coordinates, weather URL and clock. `WEATHER_URL` and
 * `RALLY_NOW` are read here, outside the cached scope.
 *
 * - A reused value must pass `isFresh` at `instant`; otherwise this falls
 *   through to one uncached load.
 * - A value this process filled during this call can be stamped after
 *   `instant` (live clock); it is accepted rather than fetched a second time.
 * - Failures throw a `WeatherError` carrying the load's safe category.
 */
export async function getForecast(
  cityKey: string,
  lat: number,
  lon: number,
  instant: Date,
): Promise<Forecast> {
  const url = weatherUrl();
  const clock = clockKey();
  const identity = identityOf(cityKey, lat, lon, url, clock);

  let forecast: Forecast;
  try {
    forecast = await getCachedForecast(cityKey, lat, lon, url, clock);
  } catch (cause) {
    const category = failures.get(identity) ?? failureCategory(cause);
    failures.delete(identity);
    throw new WeatherError(category, "Forecast load failed", { cause });
  }

  if (isFresh(forecast.fetchedAt, instant)) return forecast;
  const justFilled =
    fills.get(identity) === forecast.fetchedAt &&
    Date.parse(forecast.fetchedAt) >= instant.getTime();
  if (justFilled) return forecast;

  try {
    return await loadForecast(lat, lon, url);
  } catch (cause) {
    throw new WeatherError(failureCategory(cause), "Forecast load failed", { cause });
  }
}
