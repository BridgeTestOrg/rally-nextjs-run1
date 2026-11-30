import { defineConfig, devices } from '@playwright/test'

/**
 * Browser tests run against the production build (`next build` once, then
 * `next start` per server), as the Next.js Playwright guide recommends. No
 * webServer builds: locally `npm run test:e2e` builds first; in CI the build
 * step runs before `npx playwright test`. See e2e/README.md.
 */

/** Repo-root relative e2e database paths. Ticket 5's waitlist specs open WAITLIST_E2E_DB_PATH. */
export const DEFAULT_E2E_DB_PATH = 'test-results/e2e/default/rally.db'
export const WAITLIST_E2E_DB_PATH = 'test-results/e2e/waitlist/rally.db'

/** The fixed clock every app server runs at (the comps' Tue 17 Nov 2026 17:40 Denver). */
export const E2E_RALLY_NOW = '2026-11-17T17:40:00-07:00'

export const STUB_PORT = 4010
export const DEFAULT_APP_PORT = 3100
export const WAITLIST_APP_PORT = 3101

const host = '127.0.0.1'
export const E2E_WEATHER_URL = `http://${host}:${STUB_PORT}`

function appServer(port: number, databasePath: string) {
  return {
    command: `node e2e/reset-db.mjs && npx next start -p ${port}`,
    // A static file, never a page: readiness must not render or touch the DB.
    url: `http://${host}:${port}/favicon.ico`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      RALLY_NOW: E2E_RALLY_NOW,
      WEATHER_URL: E2E_WEATHER_URL,
      DATABASE_PATH: databasePath,
    },
  }
}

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
    {
      command: `node e2e/weather-stub.mjs --port ${STUB_PORT}`,
      url: `${E2E_WEATHER_URL}/healthz`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    appServer(DEFAULT_APP_PORT, DEFAULT_E2E_DB_PATH),
    appServer(WAITLIST_APP_PORT, WAITLIST_E2E_DB_PATH),
  ],
  projects: [
    {
      name: 'default',
      use: { ...devices['Desktop Chrome'], baseURL: `http://${host}:${DEFAULT_APP_PORT}` },
      // Scenario specs (ticket 2) and waitlist specs (ticket 5) run in their own projects.
      testIgnore: ['**/*.weather-*.spec.ts', '**/*.waitlist.spec.ts'],
    },
    {
      name: 'waitlist',
      use: { ...devices['Desktop Chrome'], baseURL: `http://${host}:${WAITLIST_APP_PORT}` },
      testMatch: '**/*.waitlist.spec.ts',
      // One shared database file: run serially and never retry into a dirty table.
      workers: 1,
      retries: 0,
    },
  ],
})
