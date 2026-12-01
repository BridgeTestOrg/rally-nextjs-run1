import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

// default project (ok stub, RALLY_NOW=2026-11-17T17:40:00-07:00): comp 04.

const COMP_04 = [
  {
    heading: 'Highlands Ranch, CO',
    localTime: '5:40 pm local time',
    verdict: 'Breezy',
    stats: ['41°', '14 mph', '10%'],
    nextOpen: 'Next open: Northridge Park, 6:00 pm',
  },
  {
    heading: 'Santa Monica, CA',
    localTime: '4:40 pm local time',
    verdict: 'Playable',
    stats: ['66°', '8 mph', '0%'],
    nextOpen: 'Next open: Ocean Park, 5:00 pm',
  },
  {
    heading: 'Hoboken, NJ',
    localTime: '7:40 pm local time',
    verdict: 'Not today',
    stats: ['47°', '9 mph', '70%'],
    nextOpen: 'Next open: Pier A Park, 8:30 pm',
  },
]

/** Assert the three resolved cards show exactly the comp 04 values, in CO, CA, NJ order. */
async function expectComp04Cards(page: Page) {
  const cards = page.locator('#live').getByRole('listitem')
  await expect(cards).toHaveCount(3)
  await expect(cards.getByRole('heading', { level: 3 })).toHaveText(COMP_04.map((c) => c.heading))
  for (const [i, expected] of COMP_04.entries()) {
    const card = cards.nth(i)
    await expect(card.getByText(expected.localTime, { exact: true })).toBeVisible()
    await expect(card.locator('[data-variant]')).toHaveText(expected.verdict)
    await expect(card.getByRole('definition')).toHaveText(expected.stats)
    await expect(card.getByRole('term')).toHaveText(['Temp', 'Wind', 'Rain'])
    await expect(card.getByText(expected.nextOpen, { exact: true })).toBeVisible()
  }
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`${viewport.width}px`, () => {
    test.use({ viewport })

    test('three city cards with the comp 04 values and a fresh stamp', async ({ page }) => {
      await page.goto('/')
      const live = page.locator('#live')
      await expect(live.locator('[aria-busy="false"]')).toBeVisible()
      await expect(live.locator('[aria-busy="true"]')).toHaveCount(0)
      await expectComp04Cards(page)
      await expect(live.getByText('National Weather Service · updated just now', { exact: true })).toBeVisible()
    })
  })
}

async function cardTops(page: Page): Promise<number[]> {
  const cards = page.locator('#live').getByRole('listitem')
  await expect(cards).toHaveCount(3)
  const boxes = await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
  return boxes.map(Math.round)
}

test.describe('card layout', () => {
  test('side by side at 1280px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
    const [a, b, c] = await cardTops(page)
    expect(b).toBe(a)
    expect(c).toBe(a)
  })

  for (const width of [1024, 390]) {
    test(`stacked at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const [a, b, c] = await cardTops(page)
      expect(b).toBeGreaterThan(a)
      expect(c).toBeGreaterThan(b)
    })
  }
})
