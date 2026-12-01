import content from '../content/rally.json'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

const { card } = content.hero

const VIEWPORTS = [
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
  { name: 'phone', viewport: { width: 390, height: 844 } },
]

// Scoped to the hero card: the live cards (RNX-10) repeat the city names.
const visibleText = (page: Page, text: string) =>
  page.locator('[data-active]').getByText(text, { exact: true }).filter({ visible: true })

async function expectDefaultCard(page: Page) {
  await expect(page.locator('[data-active]')).toHaveAttribute('data-active', 'default')
  await expect(visibleText(page, card.default.badge)).toHaveCount(1)
  await expect(visibleText(page, card.default.name)).toHaveCount(1)
  await expect(visibleText(page, card.default.line)).toHaveCount(1)
  await expect(visibleText(page, card.nearYouBadge)).toHaveCount(0)
}

async function cardHeight(page: Page) {
  return (await page.locator('[data-active]').boundingBox())!.height
}

for (const { name, viewport } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport })

    for (const [timezoneId, entry] of Object.entries(card.byTimeZone)) {
      test.describe(timezoneId, () => {
        test.use({ timezoneId })

        test(`shows Near you for ${entry.name}`, async ({ page }) => {
          await page.goto('/')
          await expect(page.locator('[data-active]')).toHaveAttribute('data-active', timezoneId)
          await expect(visibleText(page, card.nearYouBadge)).toHaveCount(1)
          await expect(visibleText(page, entry.name)).toHaveCount(1)
          await expect(visibleText(page, entry.line)).toHaveCount(1)
          await expect(visibleText(page, card.default.name)).toHaveCount(0)
        })
      })
    }

    test.describe('Europe/London', () => {
      test.use({ timezoneId: 'Europe/London' })

      test('keeps the default card', async ({ page }) => {
        await page.goto('/')
        // Wait for hydration so a late swap would have happened.
        await page.waitForLoadState('networkidle')
        await expectDefaultCard(page)
      })
    })

    test.describe('JavaScript disabled', () => {
      test.use({ javaScriptEnabled: false, timezoneId: 'America/Denver' })

      test('shows the default card from server HTML', async ({ page }) => {
        await page.goto('/')
        await expectDefaultCard(page)
      })
    })

    test('the card keeps its reserved height when it swaps', async ({ browser }) => {
      const heights: number[] = []
      for (const timezoneId of ['Europe/London', ...Object.keys(card.byTimeZone)]) {
        const context = await browser.newContext({ viewport, timezoneId })
        const page = await context.newPage()
        await page.goto('/')
        await page.waitForLoadState('networkidle')
        heights.push(await cardHeight(page))
        await context.close()
      }
      expect(new Set(heights).size, `heights ${heights.join(', ')}`).toBe(1)
    })
  })
}

test.describe('narrow width and enlarged text', () => {
  test.use({ viewport: { width: 320, height: 700 }, timezoneId: 'America/Los_Angeles' })

  test('card text is complete, never clipped, and the court grows to fit', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-active]')).toHaveAttribute('data-active', 'America/Los_Angeles')
    const before = await cardHeight(page)
    await page.addStyleTag({ content: '[data-active] { font-size: 200%; } [data-active] * { font-size: inherit !important; }' })
    const after = await cardHeight(page)
    expect(after).toBeGreaterThan(before)

    const clipped = await page.locator('[data-active] p').evaluateAll((nodes) =>
      nodes.filter((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1).length,
    )
    expect(clipped).toBe(0)
    const card = (await page.locator('[data-active]').boundingBox())!
    const court = (await page.getByRole('img', { name: content.hero.courtArtLabel }).boundingBox())!
    expect(card.y + card.height).toBeLessThanOrEqual(court.y + court.height)
    expect(card.y).toBeGreaterThanOrEqual(court.y)
  })
})
