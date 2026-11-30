import { test as base, expect, type Page } from '@playwright/test'

/**
 * Shared Playwright fixtures. Every spec imports `test` and `expect` from
 * here, not from '@playwright/test'.
 *
 * The `page` fixture:
 * - records every console message of type "error" and every uncaught page
 *   error (`pageerror`), and fails the test after it runs if any were
 *   recorded (this covers hydration errors too);
 * - blocks requests to anything but the local servers, so a test can never
 *   reach an outside service. A blocked request surfaces as a console error.
 */

export type ConsoleProblem = { kind: 'console' | 'pageerror'; text: string }

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** True for URLs the browser may load during e2e tests. */
export function isLocalUrl(url: URL): boolean {
  return LOCAL_HOSTS.has(url.hostname)
}

/** Attach error collection to a page. Returns the live list of problems. */
export function collectConsoleProblems(page: Pick<Page, 'on'>): ConsoleProblem[] {
  const problems: ConsoleProblem[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push({ kind: 'console', text: message.text() })
  })
  page.on('pageerror', (error) => {
    problems.push({ kind: 'pageerror', text: error.message })
  })
  return problems
}

/** Throw when any console error or page error was recorded. */
export function assertNoConsoleProblems(problems: ConsoleProblem[]): void {
  if (problems.length > 0) {
    const lines = problems.map((p) => `[${p.kind}] ${p.text}`).join('\n')
    throw new Error(`Browser reported ${problems.length} console/page error(s):\n${lines}`)
  }
}

export const test = base.extend({
  page: async ({ page }, provide) => {
    const problems = collectConsoleProblems(page)
    await page.route((url) => !isLocalUrl(url), (route) => route.abort('blockedbyclient'))
    await provide(page)
    assertNoConsoleProblems(problems)
  },
})

export { expect }
