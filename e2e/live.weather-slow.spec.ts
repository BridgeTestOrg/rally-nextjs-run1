import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

// weather-slow project: /points answers at once and every forecastHourly
// response is delayed 2 s, on a server that starts with a cold cache.
//
// Exactly ONE test (F-19): its single navigation is the only cold load. Any
// later load would hit the cached success and never show the skeleton.

declare global {
  interface Window {
    __liveLayoutShift: number
  }
}

// Comp 04 at RALLY_NOW. Kept local: a spec file may not import another spec.
const COMP_04 = [
  ['Highlands Ranch, CO', '5:40 pm local time', 'Breezy', ['41°', '14 mph', '10%'], 'Next open: Northridge Park, 6:00 pm'],
  ['Santa Monica, CA', '4:40 pm local time', 'Playable', ['66°', '8 mph', '0%'], 'Next open: Ocean Park, 5:00 pm'],
  ['Hoboken, NJ', '7:40 pm local time', 'Not today', ['47°', '9 mph', '70%'], 'Next open: Pier A Park, 8:30 pm'],
] as const

async function expectComp04Cards(page: Page) {
  const cards = page.locator('#live').getByRole('listitem')
  await expect(cards).toHaveCount(3)
  await expect(cards.getByRole('heading', { level: 3 })).toHaveText(COMP_04.map((c) => c[0]))
  for (const [i, [, localTime, verdict, stats, nextOpen]] of COMP_04.entries()) {
    const card = cards.nth(i)
    await expect(card.getByText(localTime, { exact: true })).toBeVisible()
    await expect(card.locator('[data-variant]')).toHaveText(verdict)
    await expect(card.getByRole('definition')).toHaveText([...stats])
    await expect(card.getByText(nextOpen, { exact: true })).toBeVisible()
  }
}

test.use({ viewport: { width: 390, height: 844 } })

test('the page arrives before the cards; the skeleton shimmers, then swaps with CLS < 0.1', async ({ page }) => {
  await page.addInitScript(() => {
    window.__liveLayoutShift = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
        if (!entry.hadRecentInput) window.__liveLayoutShift += entry.value
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })

  // Return as soon as the response starts: the page's load event only fires
  // once the streamed cards have arrived.
  await page.goto('/#live', { waitUntil: 'commit' })

  const live = page.locator('#live')
  const busy = live.locator('[aria-busy="true"]')
  await expect(busy).toBeVisible()
  await expect(live.getByText('Loading live conditions…', { exact: true })).toBeVisible()

  // While the weather is still loading, the sections below have already arrived.
  await expect(page.locator('#faq-heading')).toBeVisible()
  await expect(page.locator('#waitlist-heading')).toBeVisible()
  await expect(busy).toBeVisible()

  // The shimmer runs at 1.4 s and stops under reduced motion.
  const shimmer = live.locator('[data-live-shimmer]').first()
  expect(await shimmer.evaluate((el) => getComputedStyle(el).animationDuration)).toBe('1.4s')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await shimmer.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  await expect(busy).toBeVisible()

  // Then the comp 04 cards replace the skeleton.
  await expect(live.locator('[aria-busy="false"]')).toBeVisible({ timeout: 10_000 })
  await expect(busy).toHaveCount(0)
  await expectComp04Cards(page)
  await expect(live.getByText('National Weather Service · updated just now', { exact: true })).toBeVisible()

  const shift = await page.evaluate(() => window.__liveLayoutShift)
  expect(shift).toBeLessThan(0.1)
})
