# RNX-9: Courts and weather data layer

## What changed

Rally's server-side data layer: the six-court data source, all court-local
schedule logic, the finder filter parser and court query, the verdict rules,
the National Weather Service (NWS) client with a per-city 3 s budget and a
success-only cache, the conditions service, and two JSON routes:
`GET /api/courts` and `GET /api/conditions`. There is no UI in this change.
Live conditions (RNX-10) and the court finder (RNX-11) build on the contracts
below.

## Why

The brief's outside contract fixes the two JSON shapes, the NWS steps, the
User-Agent, the 3 s per-city budget and the 10-minute success-only cache. The
later UI tickets need one shared implementation of hours, closures, slots and
the next open slot, in each court's local time, driven by the replaceable
`RALLY_NOW` clock.

## How it works

| Module | Kind | Role |
|---|---|---|
| `data/courts.json` | data | Byte-identical copy of `rally-brief/data/courts.json`. |
| `lib/zoned.ts` | pure | `Intl`-based zone adapter: `localParts`, `zonedInstant` (DST gap → first valid instant; overlap → earlier), `isoWithOffset` (`2026-11-17T18:00:00-07:00`, never `Z`), `addLocalDays`. |
| `lib/schedule.ts` | pure | `Court` type; the one opening-hours rule (`OPENING_HOURS`); `hours`, `closureOn`, `targetDate`, `slotsFor`, `openNow`, `status`, `nextOpenForCity`. |
| `lib/filters.ts` | pure | `Filters`, `parseFilters`, `inTimeBucket`. |
| `lib/verdict.ts` | pure | `verdict({tempF, windMph, rainPct})`. |
| `lib/courts.ts` | `server-only` | Only importer of the court JSON. Validates it at module load (shape, six-court roster, city/state pairs, IANA zones, coordinates, `HH:MM` slots inside `[open, close)`, `openingHours` matching `lib/schedule.ts`, real closure dates). `getCourts`, `openingHours`, `queryCourts`, `courtsApi`. |
| `lib/weather.ts` | `server-only` | Only module that calls `fetch`. `fetchForecast` (two calls, one signal, same-origin check, redirects refused, full payload validation), `isFresh`, and `getForecast` (the cache). |
| `lib/conditions.ts` | `server-only` | `getConditions(instant)`: three cities in CO, CA, NJ order via `Promise.all`, each isolated in its own `try/catch`. |
| `app/api/courts/route.ts` | route | `await connection()`, then `now()`; `courtsApi(parseFilters(searchParams), instant)`. |
| `app/api/conditions/route.ts` | route | `await connection()`, then `now()`; `getConditions`, projected to the public shape. |

Both routes answer with `Cache-Control: no-store`. Only the two routes and the
forecast's `fetchedAt` stamp read the clock (`now()` from `lib/clock.ts`).

### Caching (Approach A)

`getCachedForecast(cityKey, lat, lon, weatherUrl, clockKey)` uses
`"use cache"` with `cacheLife({ stale: 60, revalidate: 300, expire: 600 })`.
`WEATHER_URL` and `RALLY_NOW` are read outside the cached scope and passed in,
so a changed court, weather URL or clock never reuses another forecast. Only
a fully validated forecast is returned; failures throw and are not cached. A
reused value must pass `isFresh(fetchedAt, instant)` (≤ 10 minutes old, not
in the future), otherwise one uncached load runs. A value this process filled
during the call is accepted even when stamped just after `instant`.

The choice was made by a production probe (`next build` + `next start`
against the `weather-fail-one` stub). The commands and hit counts are in the
RNX-9 pull request description.

### Failure handling

- Per city: an upstream, timeout or payload failure makes only that city
  `available: false`, keeps `nextOpen`, and logs once:
  `console.error("[conditions] weather unavailable", { city, category })`.
  No URL, body or upstream message is logged.
- A slot outside the forecast's coverage, or no slot in the next 7 days
  (`nextOpen: null`, no fetch), is a normal unavailable result and is not
  logged.
- A malformed `data/courts.json` (module load) and an invalid `RALLY_NOW`
  (route-level `now()`) stay hard failures.

## Configuration

| Setting | Effect |
|---|---|
| `WEATHER_URL` | NWS base URL, default `https://api.weather.gov`. The only outbound host; must be http(s) with no credentials. |
| `RALLY_NOW` | Fixed clock (ISO with offset). Also part of the forecast cache key. |

Neither is exposed as `NEXT_PUBLIC_*`. New dependency: `server-only`.

## Examples

```sh
RALLY_NOW=2026-11-17T17:40:00-07:00 WEATHER_URL=http://127.0.0.1:4010 npm start
curl 'http://localhost:3000/api/courts?state=CA'
curl 'http://localhost:3000/api/conditions'
```

At `RALLY_NOW=2026-11-17T17:40:00-07:00` with the `ok` stub:
Northridge Park "Open until 10 pm" with today `["18:00","20:30"]`; Church
Square Park closed now; Redstone Park open with no slots left; conditions
CO breezy (41/14/10), CA playable (66/8/0), NJ not_today (47/9/70).
