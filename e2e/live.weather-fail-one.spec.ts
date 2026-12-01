import { test, expect } from './fixtures'

// weather-fail-one project (comp 06): Hoboken /points returns HTTP 500; CO and
// CA are ok. No CLS assertion here.

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`${viewport.width}px`, () => {
    test.use({ viewport })

    test('only Hoboken shows the unavailable message, in a card as tall as its siblings', async ({ page }) => {
      await page.goto('/')
      const live = page.locator('#live')
      await expect(live.locator('[aria-busy="false"]')).toBeVisible()

      const cards = live.getByRole('listitem')
      await expect(cards).toHaveCount(3)
      await expect(cards.getByRole('heading', { level: 3 })).toHaveText([
        'Highlands Ranch, CO',
        'Santa Monica, CA',
        'Hoboken, NJ',
      ])

      // Highlands Ranch and Santa Monica render normally.
      await expect(cards.nth(0).locator('[data-variant]')).toHaveText('Breezy')
      await expect(cards.nth(0).getByRole('definition')).toHaveText(['41°', '14 mph', '10%'])
      await expect(cards.nth(0).getByText('Next open: Northridge Park, 6:00 pm', { exact: true })).toBeVisible()
      await expect(cards.nth(1).locator('[data-variant]')).toHaveText('Playable')
      await expect(cards.nth(1).getByRole('definition')).toHaveText(['66°', '8 mph', '0%'])
      await expect(cards.nth(1).getByText('Next open: Ocean Park, 5:00 pm', { exact: true })).toBeVisible()

      // Hoboken: the message and note, no badge or stats.
      const hoboken = cards.nth(2)
      await expect(hoboken.getByText('7:40 pm local time', { exact: true })).toBeVisible()
      await expect(hoboken.getByText('Conditions unavailable for Hoboken right now.', { exact: true })).toBeVisible()
      await expect(hoboken.getByText('Courts are still bookable.', { exact: true })).toBeVisible()
      await expect(hoboken.locator('[data-variant]')).toHaveCount(0)
      await expect(hoboken.getByRole('definition')).toHaveCount(0)
      for (const i of [0, 1]) {
        await expect(cards.nth(i).getByText('Conditions unavailable', { exact: false })).toHaveCount(0)
      }

      const heights = await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))
      expect(heights[2]).toBe(heights[0])
      expect(heights[2]).toBe(heights[1])

      await expect(live.getByText('National Weather Service · updated just now', { exact: true })).toBeVisible()
    })
  })
}
