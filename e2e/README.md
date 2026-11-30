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

`playwright.config.ts` starts three servers. No webServer runs a build.

| Server | Port | Command | Ready when |
|---|---|---|---|
| Weather stub | 4010 | `node e2e/weather-stub.mjs --port 4010` | `GET /healthz` returns 200 |
| Default app | 3100 | `node e2e/reset-db.mjs && npx next start -p 3100` | `GET /favicon.ico` returns 200 |
| Waitlist app | 3101 | `node e2e/reset-db.mjs && npx next start -p 3101` | `GET /favicon.ico` returns 200 |

Each app server gets:

- `RALLY_NOW=2026-11-17T17:40:00-07:00`, the moment the comps were frozen at;
- `WEATHER_URL=http://127.0.0.1:4010`, the stub;
- its own `DATABASE_PATH` (below).

`e2e/reset-db.mjs` runs first. It deletes that server's `rally.db`,
`rally.db-wal` and `rally.db-shm` and creates the parent directory. It refuses
(non-zero exit, nothing deleted) if `DATABASE_PATH` is unset or outside
`test-results/e2e/`, so `data/rally.db` is never touched.

Playwright's own output goes to `test-results/artifacts/` so its cleanup never
removes the e2e databases. `test-results/`, `playwright-report/` and
`blob-report/` are git-ignored.

## Projects and file-suffix convention

| Project | Base URL | Picks up | Notes |
|---|---|---|---|
| `default` | `http://127.0.0.1:3100` | every `*.spec.ts` except the two patterns below | |
| `waitlist` | `http://127.0.0.1:3101` | `**/*.waitlist.spec.ts` | `workers: 1`, `retries: 0`, one shared DB |

- `*.waitlist.spec.ts` runs in the `waitlist` project (ticket 5).
- `*.weather-<scenario>.spec.ts` is reserved for the weather scenario projects
  that ticket 2 adds. `default` ignores these files.

So later tickets add spec files without editing the default project.

## Exported constants

`playwright.config.ts` exports these (all paths are repo-root relative):

- `DEFAULT_E2E_DB_PATH` = `test-results/e2e/default/rally.db`
- `WAITLIST_E2E_DB_PATH` = `test-results/e2e/waitlist/rally.db`, so waitlist
  specs can open exactly the file their server writes
- `E2E_RALLY_NOW`, `E2E_WEATHER_URL` and the three port numbers

## Writing specs

- Import `test` and `expect` from `./fixtures`, never from `@playwright/test`.
  Its `page` fixture fails the test on any console error or uncaught page
  error. For a page you create yourself (`browser.newContext()`), call
  `collectConsoleProblems(page)` and `assertNoConsoleProblems(...)`.
- Navigate with relative URLs (`page.goto('/')`) so the project's base URL
  applies.
- The browser must not contact outside services. Only the stub serves weather.

## CI

`.github/workflows/ci.yml` runs, in one job: lint, unit tests, `npm run
build`, `npx playwright install --with-deps chromium`, then `npx playwright
test` with `CI=true`. On failure it uploads `playwright-report/`.
