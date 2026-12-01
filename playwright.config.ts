import { defineConfig, devices } from '@playwright/test'

/**
 * Browser tests run against the production build (`next build` once, then
 * `next start` per server), as the Next.js Playwright guide recommends. No
 * webServer builds: locally `npm run test:e2e` builds first; in CI the build
 * step runs before `npx playwright test`. See e2e/README.md.
 *
 * Every weather scenario gets its own stub process and its own app server,
 * so a scenario's forecast cache and stub hit counts never leak into another.
 */

/** Repo-root relative e2e database paths. Ticket 5's waitlist specs open WAITLIST_E2E_DB_PATH. */
export const DEFAULT_E2E_DB_PATH = 'test-results/e2e/default/rally.db'
export const WAITLIST_E2E_DB_PATH = 'test-results/e2e/waitlist/rally.db'

/** The fixed clock every app server runs at (the comps' Tue 17 Nov 2026 17:40 Denver). */
export const E2E_RALLY_NOW = '2026-11-17T17:40:00-07:00'

/** The `ok` stub, shared by the default and waitlist app servers. */
export const STUB_PORT = 4010
export const DEFAULT_APP_PORT = 3100
export const WAITLIST_APP_PORT = 3101

const host = '127.0.0.1'
export const E2E_WEATHER_URL = `http://${host}:${STUB_PORT}`

/** One isolated app server + stub per weather scenario. */
export const WEATHER_SCENARIOS = {
  'weather-slow': { appPort: 3102, stubPort: 4011 },
  'weather-timeout': { appPort: 3103, stubPort: 4012 },
  'weather-fail-one': { appPort: 3104, stubPort: 4013 },
  'weather-fail-all': { appPort: 3105, stubPort: 4014 },
} as const

export type WeatherScenario = keyof typeof WEATHER_SCENARIOS

const reuseExistingServer = !process.env.CI

/** Repo-root relative database path for a scenario project. */
export function scenarioDbPath(scenario: WeatherScenario): string {
  return `test-results/e2e/${scenario}/rally.db`
}

function stubServer(port: number, scenario: 'ok' | WeatherScenario) {
  return {
    command: `node e2e/weather-stub.mjs --port ${port} --scenario ${scenario}`,
    url: `http://${host}:${port}/healthz`,
    reuseExistingServer,
    timeout: 30_000,
  }
}

function appServer(port: number, databasePath: string, weatherUrl: string) {
  return {
    command: `node e2e/reset-db.mjs && npx next start -p ${port}`,
    // A static file, never a page or an API route: readiness must not
    // render, touch the DB, or warm the forecast cache.
    url: `http://${host}:${port}/favicon.ico`,
    reuseExistingServer,
    timeout: 120_000,
    env: {
      RALLY_NOW: E2E_RALLY_NOW,
      WEATHER_URL: weatherUrl,
      DATABASE_PATH: databasePath,
    },
  }
}

const scenarioNames = Object.keys(WEATHER_SCENARIOS) as WeatherScenario[]

export default defineConfig({
  testDir: './e2e',
  // Keep Playwright's own output away from test-results/e2e/ (the e2e databases).
  outputDir: 'test-results/artifacts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    stubServer(STUB_PORT, 'ok'),
    appServer(DEFAULT_APP_PORT, DEFAULT_E2E_DB_PATH, E2E_WEATHER_URL),
    appServer(WAITLIST_APP_PORT, WAITLIST_E2E_DB_PATH, E2E_WEATHER_URL),
    ...scenarioNames.flatMap((scenario) => {
      const { appPort, stubPort } = WEATHER_SCENARIOS[scenario]
      return [stubServer(stubPort, scenario), appServer(appPort, scenarioDbPath(scenario), `http://${host}:${stubPort}`)]
    }),
  ],
  projects: [
    {
      name: 'default',
      use: { ...devices['Desktop Chrome'], baseURL: `http://${host}:${DEFAULT_APP_PORT}` },
      metadata: { stubURL: E2E_WEATHER_URL },
      // Scenario specs (ticket 2) and waitlist specs (ticket 5) run in their own projects.
      testIgnore: ['**/*.weather-*.spec.ts', '**/*.waitlist.spec.ts'],
    },
    {
      name: 'waitlist',
      use: { ...devices['Desktop Chrome'], baseURL: `http://${host}:${WAITLIST_APP_PORT}` },
      metadata: { stubURL: E2E_WEATHER_URL },
      testMatch: '**/*.waitlist.spec.ts',
      // One shared database file: run serially and never retry into a dirty table.
      workers: 1,
      retries: 0,
    },
    ...scenarioNames.map((scenario) => {
      const { appPort, stubPort } = WEATHER_SCENARIOS[scenario]
      return {
        name: scenario,
        use: { ...devices['Desktop Chrome'], baseURL: `http://${host}:${appPort}` },
        metadata: { stubURL: `http://${host}:${stubPort}` },
        testMatch: `**/*.${scenario}.spec.ts`,
        // weather-slow (F-19): its app server starts cold and nothing warms
        // its cache, so run its specs one at a time with no retries; a retry
        // would see a warm cache. The other scenarios compare hit deltas.
        ...(scenario === 'weather-slow' ? { workers: 1, retries: 0 } : {}),
      }
    }),
  ],
})
