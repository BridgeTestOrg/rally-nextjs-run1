# Browser tests (Playwright)

The specs in this folder run in Chromium against the **production build**,
never `next dev`.

## Running locally

```sh
npx playwright install chromium   # once per machine
npm run test:e2e                  # npm run build, then playwright test
```

`npm run e2e` runs `playwright test` without building. Use it only when the
current build in `.next/` is already up to date.

Locally, a server already listening on one of the ports below is reused
(`reuseExistingServer: !process.env.CI`). Stop any server from another
checkout first, or you will test that checkout's code. CI always starts fresh
servers.

## Servers

`playwright.config.ts` starts one app server and one weather stub per
project. No webServer runs a build: every app server runs `next start` only,
against the one build made before Playwright starts.

| Project | App port | Stub port | Stub scenario | `DATABASE_PATH` |
|---|---|---|---|---|
| `default` | 3100 | 4010 | `ok` | `test-results/e2e/default/rally.db` |
| `waitlist` | 3101 | 4010 (shared) | `ok` | `test-results/e2e/waitlist/rally.db` |
| `weather-slow` | 3102 | 4011 | `weather-slow` | `test-results/e2e/weather-slow/rally.db` |
| `weather-timeout` | 3103 | 4012 | `weather-timeout` | `test-results/e2e/weather-timeout/rally.db` |
| `weather-fail-one` | 3104 | 4013 | `weather-fail-one` | `test-results/e2e/weather-fail-one/rally.db` |
| `weather-fail-all` | 3105 | 4014 | `weather-fail-all` | `test-results/e2e/weather-fail-all/rally.db` |

- Stub command: `node e2e/weather-stub.mjs --port <port> --scenario <scenario>`;
  ready when `GET /healthz` returns 200.
- App command: `node e2e/reset-db.mjs && npx next start -p <port>`; ready when
  `GET /favicon.ico` returns 200. Readiness never renders a page or calls an
  API route, so it neither touches the database nor warms the forecast cache.

Each app server gets:

- `RALLY_NOW=2026-11-17T17:40:00-07:00`, the moment the comps were frozen at;
- `WEATHER_URL` pointing at its own project's stub (above);
- its own `DATABASE_PATH` (above).

`e2e/reset-db.mjs` runs first. It deletes that server's `rally.db`,
`rally.db-wal` and `rally.db-shm` and creates the parent directory. It refuses
(non-zero exit, nothing deleted) if `DATABASE_PATH` is unset or outside
`test-results/e2e/`, so `data/rally.db` is never touched.

Playwright's own output goes to `test-results/artifacts/` so its cleanup never
removes the e2e databases. `test-results/`, `playwright-report/` and
`blob-report/` are git-ignored.

## Weather stub scenarios

`e2e/weather-stub.mjs` is a plain Node `http` server with no dependencies. The
scenario is fixed per process (`--scenario`, else `STUB_SCENARIO`, else `ok`);
there is no control or reset endpoint. The port comes from `--port`, else
`STUB_PORT`, else `PORT`, else 4010.

- `/points/{lat},{lon}` maps to the nearest launch city and links to
  `/gridpoints/{CO|CA|NJ}/hourly`.
- The hourly forecast has 192 one-hour periods from 2026-11-16 00:00 to
  2026-11-24 00:00 local, at each city's standard offset.

| Scenario | Behaviour |
|---|---|
| `ok` | Comp 04: CO 41 °F, "14 mph", 10% (breezy); CA 66, "8 mph", 0 (playable); NJ 47, "9 mph", 70 (not_today). |
| `weather-slow` | `/points` answers at once; each hourly response is delayed 2 s (ok values). |
| `weather-timeout` | Every request, `/points` included, waits 4 s: past the app's 3 s budget. |
| `weather-fail-one` | Hoboken (NJ) `/points` returns HTTP 500 (comp 06); CO and CA as in `ok`. |
| `weather-fail-all` | Every `/points` returns HTTP 500 (comp 07). |

`GET /__hits` is read-only: `{ points: {CO, CA, NJ}, hourly: {CO, CA, NJ},
userAgent: {CO, CA, NJ} }` (request counts and the last `User-Agent` seen).
Counts only grow, so specs compare deltas between two readings.

## Projects and file-suffix convention

| Project | Picks up | Notes |
|---|---|---|
| `default` | every `*.spec.ts` except the two patterns below | |
| `waitlist` | `**/*.waitlist.spec.ts` | `workers: 1`, `retries: 0`, one shared DB |
| `weather-<scenario>` | `**/*.weather-<scenario>.spec.ts` | its own app server and stub |

- `*.waitlist.spec.ts` runs in the `waitlist` project (ticket 5).
- `*.weather-<scenario>.spec.ts` runs only in that scenario's project. The
  `default` project ignores these files.
- `weather-slow` runs with `workers: 1` and `retries: 0`. Its app server
  starts with a cold forecast cache and nothing warms it, so the first spec
  sees the slow path; a retry would see a warm cache. This ticket adds no
  `weather-slow` spec; ticket 3 adds `e2e/live.weather-slow.spec.ts`.

So later tickets add spec files (for example `e2e/live.weather-*.spec.ts`)
without editing `playwright.config.ts`.

## API specs

The `e2e/api.*.spec.ts` family checks `/api/courts` and `/api/conditions`
with Playwright's `request` fixture against each project's `baseURL`, and
reads the project's stub through `testInfo.project.metadata.stubURL` (see
`e2e/api-helpers.ts`):

- `api.spec.ts` (`default`): `/api/courts` checks and the comp 04 conditions;
- `api.weather-fail-one.spec.ts`: Hoboken unavailable, retried on every
  request, CO and CA reused;
- `api.weather-fail-all.spec.ts`: every city unavailable, status 200;
- `api.weather-timeout.spec.ts`: under 4 s with every city cut off at 3 s,
  and timeouts retried.

## Exported constants

`playwright.config.ts` exports these (all paths are repo-root relative):

- `DEFAULT_E2E_DB_PATH` = `test-results/e2e/default/rally.db`
- `WAITLIST_E2E_DB_PATH` = `test-results/e2e/waitlist/rally.db`, so waitlist
  specs can open exactly the file their server writes
- `scenarioDbPath(scenario)` for the scenario projects
- `E2E_RALLY_NOW`, `E2E_WEATHER_URL`, `STUB_PORT`, the app port numbers and
  `WEATHER_SCENARIOS` (each scenario's app and stub ports)

## Writing specs

- Import `test` and `expect` from `./fixtures`, never from `@playwright/test`.
  Its `page` fixture fails the test on any console error or uncaught page
  error. For a page you create yourself (`browser.newContext()`), call
  `collectConsoleProblems(page)` and `assertNoConsoleProblems(...)`.
- Navigate with relative URLs (`page.goto('/')`) so the project's base URL
  applies.
- The browser must not contact outside services. Only the stub serves weather.
- Read a project's stub with `testInfo.project.metadata.stubURL`, never a
  hard-coded port.

## CI

`.github/workflows/ci.yml` runs, in one job: lint, unit tests, `npm run
build`, `npx playwright install --with-deps chromium`, then `npx playwright
test` with `CI=true`. On failure it uploads `playwright-report/`.
