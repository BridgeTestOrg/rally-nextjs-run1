import type { Locator, Page, Request, Route } from '@playwright/test'
import content from '../content/rally.json'
import { openDb } from '../lib/db'
import { WAITLIST_E2E_DB_PATH } from '../playwright.config'
import { test, expect } from './fixtures'

// Runs only in the `waitlist` project: one worker, no retries, its own app
// server whose DATABASE_PATH is WAITLIST_E2E_DB_PATH and RALLY_NOW is
// 2026-11-17T17:40:00-07:00.

const copy = content.waitlist

/** Run `fn` on a migrated handle to the waitlist server's database. */
function withDb<T>(fn: (db: ReturnType<typeof openDb>) => T): T {
  const db = openDb(WAITLIST_E2E_DB_PATH)
  try {
    return fn(db)
  } finally {
    db.close()
  }
}

function countRows(email: string): number {
  return withDb((db) => {
    const row = db.prepare('SELECT COUNT(*) AS n FROM waitlist WHERE email = ?').get(email) as { n: number }
    return Number(row.n)
  })
}

test.beforeEach(() => {
  // Tests run serially in one worker, so no request is in flight.
  withDb((db) => {
    db.exec('BEGIN IMMEDIATE')
    db.exec('DELETE FROM waitlist')
    db.exec('COMMIT')
  })
})

function isActionPost(request: Request): boolean {
  return request.method() === 'POST' && request.headers()['next-action'] !== undefined
}

/** Hold every server-action POST until the returned release() is called. */
async function holdActions(page: Page) {
  const held: Route[] = []
  let release!: () => void
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/*', async (route) => {
    if (!isActionPost(route.request())) return route.fallback()
    held.push(route)
    await released
    await route.continue()
  })
  return { held, release }
}

function region(page: Page): Locator {
  return page.locator('#waitlist')
}

async function fill(page: Page, email: string, city = 'highlands-ranch', level = copy.levels.mid) {
  const waitlist = region(page)
  await waitlist.getByLabel(copy.fields.email).fill(email)
  await waitlist.getByLabel(copy.fields.city).selectOption(city)
  // Click the segment (the label), as a user does; the native radio inside
  // covers a checked segment.
  await waitlist.locator('label').filter({ hasText: level }).click()
}

function submitButton(page: Page): Locator {
  return region(page).getByRole('button', { name: copy.submit })
}

test('a bad email shows the error under the field and keeps the input (comp 14)', async ({ page }) => {
  await page.goto('/')
  await fill(page, 'sam@')
  await submitButton(page).click()

  const email = region(page).getByLabel(copy.fields.email)
  await expect(region(page).getByText(copy.errors.email)).toBeVisible()
  await expect(email).toHaveValue('sam@')
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  const describedBy = await email.getAttribute('aria-describedby')
  expect(describedBy).toBeTruthy()
  await expect(page.locator(`#${describedBy}`)).toHaveText(copy.errors.email)
  await expect(email).toBeFocused()
  await expect(region(page).getByLabel(copy.fields.city)).toHaveValue('highlands-ranch')
  await expect(region(page).getByRole('radio', { name: copy.levels.mid })).toBeChecked()
  expect(countRows('sam@')).toBe(0)
})

test('a valid sign-up shows the place for the city and a link to the courts (comp 17)', async ({ page }) => {
  await page.goto('/')
  await fill(page, 'first@example.com')
  await submitButton(page).click()

  await expect(region(page).getByRole('heading', { name: "You're #1 for Highlands Ranch, CO." })).toBeVisible()
  await expect(region(page).getByText(copy.success.badge)).toBeVisible()
  await expect(region(page).getByRole('link', { name: copy.success.cta })).toHaveAttribute('href', '#courts')
  await expect(region(page).locator('form')).toHaveCount(0)
  expect(countRows('first@example.com')).toBe(1)
})

test('the same email again shows "already on the list" with the original join date (comp 16)', async ({ page }) => {
  await page.goto('/')
  await fill(page, 'again@example.com')
  await submitButton(page).click()
  await expect(region(page).getByRole('heading', { name: "You're #1 for Highlands Ranch, CO." })).toBeVisible()

  await page.reload()
  await fill(page, '  AGAIN@example.com ', 'hoboken', copy.levels.pro)
  await submitButton(page).click()

  await expect(region(page).getByRole('heading', { name: copy.duplicate.title })).toBeVisible()
  await expect(region(page).getByText(copy.duplicate.badge, { exact: true })).toBeVisible()
  const body = region(page).getByText('joined the Highlands Ranch, CO list on 17 Nov')
  await expect(body).toBeVisible()
  await expect(region(page).getByRole('link', { name: copy.success.cta })).toHaveCount(0)
  expect(countRows('again@example.com')).toBe(1)
})

test('while joining the button is disabled and announced, and a second press does nothing (comp 15)', async ({
  page,
}) => {
  const actionPosts: string[] = []
  page.on('request', (request) => {
    if (isActionPost(request)) actionPosts.push(request.url())
  })
  const { held, release } = await holdActions(page)
  await page.goto('/')
  await fill(page, 'pending@example.com')
  await submitButton(page).click()

  const pending = region(page).getByRole('button', { name: copy.submitting })
  await expect(pending).toBeDisabled()
  await expect(region(page).getByRole('status')).toHaveText(copy.submitting)
  await expect.poll(() => held.length).toBe(1)

  // A second press, and a scripted submit that bypasses the disabled button.
  await pending.click({ force: true })
  await region(page).locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit())

  release()
  await expect(region(page).getByRole('heading', { name: "You're #1 for Highlands Ranch, CO." })).toBeVisible()
  await expect(region(page).getByRole('status')).toHaveText('')
  expect(actionPosts).toHaveLength(1)
  expect(countRows('pending@example.com')).toBe(1)
})

test('the pending spinner stops under prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { release } = await holdActions(page)
  await page.goto('/')
  await fill(page, 'motion@example.com')
  await submitButton(page).click()

  const spinner = region(page).locator('[data-spinner]')
  await expect(spinner).toBeAttached()
  await expect(spinner).toHaveCSS('animation-name', 'none')
  release()
  await expect(region(page).getByRole('heading', { name: "You're #1 for Highlands Ranch, CO." })).toBeVisible()
})

test('the spinner spins at 0.8s without reduced motion', async ({ page }) => {
  const { release } = await holdActions(page)
  await page.goto('/')
  await fill(page, 'spin@example.com')
  await submitButton(page).click()

  const spinner = region(page).locator('[data-spinner]')
  await expect(spinner).toHaveCSS('animation-name', 'rally-spin')
  await expect(spinner).toHaveCSS('animation-duration', '0.8s')
  release()
  await expect(region(page).getByRole('heading', { name: "You're #1 for Highlands Ranch, CO." })).toBeVisible()
})

test('every waitlist control is at least 44px tall and the button at least 48px', async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 320, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto('/')
    const waitlist = region(page)
    const boxes = {
      email: await waitlist.getByLabel(copy.fields.email).boundingBox(),
      city: await waitlist.getByLabel(copy.fields.city).boundingBox(),
      button: await submitButton(page).boundingBox(),
    }
    expect(boxes.email!.height).toBeGreaterThanOrEqual(44)
    expect(boxes.city!.height).toBeGreaterThanOrEqual(44)
    expect(boxes.button!.height).toBeGreaterThanOrEqual(48)
    for (const label of Object.values(copy.levels)) {
      const box = await waitlist.locator('label').filter({ hasText: label }).boundingBox()
      expect(box!.height, `${label} at ${viewport.width}px`).toBeGreaterThanOrEqual(44)
    }
  }
})

test('the level radios work from the keyboard and show the focus ring on the segment', async ({ page }) => {
  await page.goto('/')
  const first = region(page).getByRole('radio', { name: copy.levels.new })
  await first.focus()
  await page.keyboard.press('ArrowRight')
  const mid = region(page).getByRole('radio', { name: copy.levels.mid })
  await expect(mid).toBeChecked()
  await expect(mid).toBeFocused()
  await expect(mid).toHaveCSS('outline-width', '3px')
  await expect(mid).toHaveCSS('outline-color', 'rgb(37, 99, 235)')
  await expect(mid).toHaveCSS('outline-offset', '2px')
  const segment = await region(page).locator('label').filter({ hasText: copy.levels.mid }).boundingBox()
  const control = await mid.boundingBox()
  expect(control).toEqual(segment)
  await expect(region(page).locator('label').filter({ hasText: copy.levels.mid })).toHaveCSS(
    'background-color',
    'rgb(20, 83, 45)',
  )
})

test('the live regions exist from the first render and persist across states', async ({ page }) => {
  await page.goto('/')
  const status = region(page).getByRole('status')
  await expect(status).toHaveAttribute('aria-live', 'polite')
  await expect(status).toHaveText('')
  const result = region(page).locator('[data-waitlist-result]')
  await expect(result).toHaveAttribute('aria-live', 'polite')

  await fill(page, 'live@example.com')
  await submitButton(page).click()
  await expect(result.getByRole('heading', { name: "You're #1 for Highlands Ranch, CO." })).toBeVisible()
  await expect(status).toBeAttached()
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('a native post of a valid form renders the success panel and keeps the query string', async ({ page }) => {
    await page.goto('/?from=nojs#waitlist')
    await fill(page, 'nojs@example.com', 'santa-monica', copy.levels.new)
    await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), submitButton(page).click()])

    await expect(region(page).getByRole('heading', { name: "You're #1 for Santa Monica, CA." })).toBeVisible()
    expect(new URL(page.url()).search).toBe('?from=nojs')
    expect(countRows('nojs@example.com')).toBe(1)
  })

  test('a native post of a bad email renders the error and keeps the input', async ({ page }) => {
    await page.goto('/')
    await fill(page, 'sam@', 'hoboken', copy.levels.pro)
    await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), submitButton(page).click()])

    const email = region(page).getByLabel(copy.fields.email)
    await expect(region(page).getByText(copy.errors.email)).toBeVisible()
    await expect(email).toHaveValue('sam@')
    await expect(email).toHaveAttribute('aria-invalid', 'true')
    await expect(region(page).getByLabel(copy.fields.city)).toHaveValue('hoboken')
    await expect(region(page).getByRole('radio', { name: copy.levels.pro })).toBeChecked()
  })
})

test.describe('comp captures', () => {
  // Region screenshots for comparing by eye with comps 01 and 13–17; no pixel snapshots.
  for (const viewport of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'phone', width: 390, height: 844 },
  ]) {
    test(`waitlist states at ${viewport.name}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      const capture = async (name: string) =>
        testInfo.attach(`${viewport.name}-${name}`, {
          body: await region(page).screenshot({ animations: 'disabled' }),
          contentType: 'image/png',
        })

      await page.goto('/')
      await capture('13-waitlist')

      await fill(page, 'sam@example')
      await submitButton(page).click()
      await expect(region(page).getByText(copy.errors.email)).toBeVisible()
      await capture('14-waitlist-error')

      const { release } = await holdActions(page)
      await region(page).getByLabel(copy.fields.email).fill('sam@example.com')
      await submitButton(page).click()
      await expect(region(page).getByRole('button', { name: copy.submitting })).toBeDisabled()
      await capture('15-waitlist-joining')
      release()
      await expect(region(page).getByRole('heading', { name: "You're #1 for Highlands Ranch, CO." })).toBeVisible()
      await capture('17-waitlist-success')

      // Released holds pass every later action straight through.
      await page.reload()
      await fill(page, 'sam@example.com')
      await submitButton(page).click()
      await expect(region(page).getByRole('heading', { name: copy.duplicate.title })).toBeVisible()
      await capture('16-waitlist-already-on-list')
    })
  }
})
