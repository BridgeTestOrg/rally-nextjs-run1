import { test, expect } from './fixtures'

// weather-fail-all project (comp 07): every /points returns HTTP 500. No CLS
// assertion here.

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`${viewport.width}px`, () => {
    test.use({ viewport })

    test('one short notice instead of the cards, and the rest of the page still renders', async ({ page }) => {
      await page.goto('/')
      const live = page.locator('#live')
      await expect(live.locator('[aria-busy="false"]')).toBeVisible()

      // No city cards.
      await expect(live.getByRole('listitem')).toHaveCount(0)
      await expect(live.getByRole('heading', { level: 3 })).toHaveCount(0)

      // One short notice: decorative icon, bold title, body copy.
      const notice = live.locator('[data-live-notice]')
      await expect(notice).toHaveCount(1)
      const icon = notice.locator('img')
      await expect(icon).toHaveAttribute('alt', '')
      await expect(icon).toBeVisible()
      const title = notice.getByText('Live conditions are unavailable right now.', { exact: true })
      await expect(title).toBeVisible()
      expect(Number(await title.evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(700)
      await expect(
        notice.getByText("Courts are still bookable. Check the sky before you go. We'll try again in a minute.", {
          exact: true,
        }),
      ).toBeVisible()
      const box = (await notice.boundingBox())!
      expect(box.height).toBeLessThan(200)

      await expect(live.getByText('National Weather Service · last checked 0 min ago', { exact: true })).toBeVisible()

      // The rest of the page keeps working.
      await expect(page.locator('#courts-heading')).toBeVisible()
      await expect(page.locator('#waitlist-heading')).toBeVisible()
      await expect(page.locator('#faq-heading')).toBeVisible()
    })
  })
}
