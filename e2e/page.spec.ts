import content from '../content/rally.json'
import { test, expect } from './fixtures'

const VIEWPORTS = [
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
  { name: 'phone', viewport: { width: 390, height: 844 } },
]

const SECTION_IDS = ['live', 'courts', 'how', 'waitlist', 'faq']

for (const { name, viewport } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport })

    test('page loads', async ({ page }) => {
      const response = await page.goto('/')
      expect(response?.status()).toBe(200)

      await expect(page).toHaveTitle(content.site.title)
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', content.site.description)
      await expect(page.locator('html')).toHaveAttribute('lang', 'en')
      expect(await page.content()).not.toContain('Create Next App')

      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        `${content.hero.headline} ${content.hero.headlineAccent}`,
      )
      for (const section of [content.live, content.finder, content.how, content.waitlist, content.faq]) {
        await expect(page.getByRole('heading', { level: 2, name: section.heading })).toBeAttached()
      }

      for (const id of SECTION_IDS) {
        await expect(page.locator(`#${id}`)).toHaveCount(1)
      }
      await expect(page.locator('#faq details')).toHaveCount(content.faq.items.length)

      // Every header and hero link lands on an element that exists.
      const hrefs = await page
        .locator('header a[href^="#"], main a[href^="#"]')
        .evaluateAll((links) => links.map((a) => a.getAttribute('href')!))
      expect(hrefs.length).toBeGreaterThanOrEqual(4)
      for (const href of new Set(hrefs)) {
        await expect(page.locator(href), `${href} target`).toHaveCount(1)
      }

      // Screenshot each comp region (01, 02, 12, 18) in memory for the visual check.
      const regions = {
        header: page.locator('header').first(),
        hero: page.locator('section[aria-labelledby="hero-heading"]'),
        shells: page.locator('#live, #courts, #waitlist'),
        how: page.locator('#how'),
        faq: page.locator('#faq'),
        footer: page.locator('footer'),
      }
      for (const [region, locator] of Object.entries(regions)) {
        await test.step(`screenshot ${region}`, async () => {
          const target = locator.first()
          await expect(target).toBeVisible()
          expect((await target.screenshot()).byteLength).toBeGreaterThan(0)
        })
      }
    })
  })
}
