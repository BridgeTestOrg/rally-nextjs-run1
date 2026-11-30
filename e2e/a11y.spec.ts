import AxeBuilder from '@axe-core/playwright'
import content from '../content/rally.json'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

const FOCUSABLE = 'a[href], button, summary, input, select, textarea'

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`${viewport.width}px`, () => {
    test.use({ viewport })

    test('axe finds no violations', async ({ page }) => {
      await page.goto('/')
      const results = await new AxeBuilder({ page }).analyze()
      expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([])
    })
  })
}

type Focused = {
  key: string
  outline: string
  offset: string
  height: number
}

/** Press Tab from the top of the page until focus cycles; return every element focused. */
async function tabThrough(page: Page): Promise<Focused[]> {
  const seen: Focused[] = []
  for (let i = 0; i < 200; i += 1) {
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      if (!el.dataset.tabKey) el.dataset.tabKey = String(Math.random())
      const style = getComputedStyle(el)
      return {
        key: el.dataset.tabKey,
        outline: `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`,
        offset: style.outlineOffset,
        height: el.getBoundingClientRect().height,
      }
    })
    if (!focused || seen.some((f) => f.key === focused.key)) break
    seen.push(focused)
  }
  return seen
}

/** Tag every visible focusable control so tab results can be matched to it. */
async function visibleControls(page: Page): Promise<string[]> {
  return page.locator(FOCUSABLE).evaluateAll((els) =>
    els
      .filter((el) => {
        const rect = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden'
      })
      .map((el) => {
        const h = el as HTMLElement
        if (!h.dataset.tabKey) h.dataset.tabKey = String(Math.random())
        return h.dataset.tabKey
      }),
  )
}

test.describe('keyboard', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('tab reaches every visible control with a 3px blue ring and 44px height', async ({ page }) => {
    await page.goto('/')
    const controls = await visibleControls(page)
    expect(controls.length).toBeGreaterThan(0)
    const focused = await tabThrough(page)

    const reached = new Set(focused.map((f) => f.key))
    expect(controls.filter((key) => !reached.has(key))).toEqual([])
    for (const f of focused) {
      expect(f.outline).toBe('3px solid rgb(37, 99, 235)')
      expect(f.offset).toBe('2px')
      expect(f.height).toBeGreaterThanOrEqual(44)
    }
  })

  test('FAQ items open and close from the keyboard', async ({ page }) => {
    await page.goto('/')
    const first = page.locator('#faq details').first()
    await first.locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(first).toHaveAttribute('open', '')
    await expect(first.getByText(content.faq.items[0].a)).toBeVisible()
    await page.keyboard.press('Space')
    await expect(first).not.toHaveAttribute('open', '')
  })
})

for (const width of [768, 390]) {
  test.describe(`header at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 } })

    test('nav links are hidden and skipped by Tab; the CTA stays', async ({ page }) => {
      await page.goto('/')
      const nav = page.getByRole('navigation', { name: content.header.navLabel })
      for (const link of content.header.nav) {
        await expect(nav.getByRole('link', { name: link.label })).toBeHidden()
      }
      const cta = nav.getByRole('link', { name: content.header.cta })
      await expect(cta).toBeVisible()

      const navLinkKeys = await nav.locator('ul a').evaluateAll((els) =>
        els.map((el) => {
          const h = el as HTMLElement
          h.dataset.tabKey = `nav-${h.getAttribute('href')}`
          return h.dataset.tabKey
        }),
      )
      expect(navLinkKeys).toHaveLength(content.header.nav.length)

      const focused = await tabThrough(page)
      expect(focused.length).toBeGreaterThan(0)
      expect(focused[0].key).toBe(await cta.evaluate((el) => (el as HTMLElement).dataset.tabKey))
      expect(focused.filter((f) => navLinkKeys.includes(f.key))).toEqual([])
    })
  })
}

test.describe('built styles', () => {
  test('the hero card badge uses the styles.md green pair', async ({ page }) => {
    await page.goto('/')
    const badge = page.locator('[data-active] [data-variant="open"]').filter({ visible: true })
    await expect(badge).toHaveCount(1)
    await expect(badge).toHaveCSS('background-color', 'rgb(220, 245, 208)')
    await expect(badge).toHaveCSS('color', 'rgb(27, 94, 32)')
    await expect(badge).toHaveCSS('border-radius', '999px')
  })

  test('the spinner spins at 0.8s and stops under prefers-reduced-motion', async ({ page }) => {
    await page.goto('/')
    const spinnerAnimation = () =>
      page.evaluate(() => {
        const el = document.createElement('span')
        el.className = 'rally-spinner'
        document.body.appendChild(el)
        const { animationName, animationDuration } = getComputedStyle(el)
        el.remove()
        return { animationName, animationDuration }
      })
    expect(await spinnerAnimation()).toEqual({ animationName: 'rally-spin', animationDuration: '0.8s' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect((await spinnerAnimation()).animationName).toBe('none')
  })
})
