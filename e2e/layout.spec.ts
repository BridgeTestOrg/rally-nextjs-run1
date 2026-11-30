import { test, expect } from './fixtures'

// No sideways scroll anywhere on / from 320px to 1280px. Later sections are
// covered automatically because the whole document is measured.
for (const width of [320, 390, 520, 768, 1024, 1280]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } })

    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.goto('/')
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth)
    })
  })
}
