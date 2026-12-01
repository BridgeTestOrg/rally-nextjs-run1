import content from '../content/rally.json'
import { test, expect } from './fixtures'
import type { Page, Request } from '@playwright/test'

// Every app server runs at RALLY_NOW=2026-11-17T17:40:00-07:00 (Tuesday), so
// these values are fixed (comps 08–11 and data/courts.json).

type RowView = { name: string; meta: string; status: string; badge: string; closed: boolean; chips: string[] }

const NORTHRIDGE_TODAY: RowView = {
  name: 'Northridge Park',
  meta: 'Highlands Ranch, CO · 4 courts · lights · free parking',
  status: 'Open until 10 pm',
  badge: '2 open',
  closed: false,
  chips: ['6:00 pm', '8:30 pm'],
}
const OCEAN_TODAY: RowView = {
  name: 'Ocean Park',
  meta: 'Santa Monica, CA · 2 courts · lights',
  status: 'Open until 10 pm',
  badge: '2 open',
  closed: false,
  chips: ['5:00 pm', '7:30 pm'],
}
const MEMORIAL_TODAY: RowView = {
  name: 'Memorial Park',
  meta: 'Santa Monica, CA · 6 courts · lights · free parking',
  status: 'Open until 10 pm',
  badge: '1 open',
  closed: false,
  chips: ['6:00 pm'],
}
const PIER_A_TODAY: RowView = {
  name: 'Pier A Park',
  meta: 'Hoboken, NJ · 3 courts · lights',
  status: 'Open until 10 pm',
  badge: '1 open',
  closed: false,
  chips: ['8:30 pm'],
}
const CHURCH_SQUARE_TODAY: RowView = {
  name: 'Church Square Park',
  meta: 'Hoboken, NJ · 2 courts',
  status: 'Closed now · opens 7 am',
  badge: 'Closed',
  closed: true,
  chips: [],
}

const SCENARIOS = {
  default: {
    url: '/',
    count: '4 courts open today',
    rows: [NORTHRIDGE_TODAY, OCEAN_TODAY, MEMORIAL_TODAY, PIER_A_TODAY, CHURCH_SQUARE_TODAY],
    checked: { state: 'all', day: 'today', time: 'any', lights: false, parking: false },
  },
  saturday: {
    url: '/?day=sat',
    count: '5 courts open on Saturday',
    rows: null,
    checked: { state: 'all', day: 'sat', time: 'any', lights: false, parking: false },
  },
  filtered: {
    url: '/?state=CO&day=tomorrow',
    count: '2 courts open tomorrow',
    rows: [
      {
        name: 'Northridge Park',
        meta: 'Highlands Ranch, CO · 4 courts · lights · free parking',
        status: 'Open 7 am to 10 pm',
        badge: '2 open',
        closed: false,
        chips: ['7:30 am', '5:00 pm'],
      },
      {
        name: 'Redstone Park',
        meta: 'Highlands Ranch, CO · 6 courts · free parking',
        status: 'Open 7 am to 7 pm',
        badge: '3 open',
        closed: false,
        chips: ['8:00 am', '10:30 am', '3:00 pm'],
      },
    ],
    checked: { state: 'CO', day: 'tomorrow', time: 'any', lights: false, parking: false },
  },
  empty: {
    url: '/?state=NJ&day=today&time=am&lights=1&parking=1',
    count: 'No courts open today',
    rows: [] as RowView[],
    checked: { state: 'NJ', day: 'today', time: 'am', lights: true, parking: true },
  },
} as const

type Checked = { state: string; day: string; time: string; lights: boolean; parking: boolean }

/** Every court row on the page, in DOM order (with JS off it is outside #courts). */
async function rows(page: Page): Promise<RowView[]> {
  return page.locator('[data-court-id]').evaluateAll((articles) =>
    articles.map((a) => {
      const ps = a.querySelectorAll('p')
      return {
        name: a.querySelector('h3')?.textContent ?? '',
        meta: ps[0]?.textContent ?? '',
        status: ps[1]?.textContent ?? '',
        badge: a.querySelector('[data-variant]')?.textContent ?? '',
        closed: a.hasAttribute('data-closed'),
        chips: [...a.querySelectorAll('li')].map((li) => li.textContent ?? ''),
      }
    }),
  )
}

async function checked(page: Page): Promise<Checked> {
  return page.locator('form[data-finder-form]').evaluate((form) => {
    const value = (name: string) =>
      (form.querySelector(`input[name="${name}"]:checked`) as HTMLInputElement | null)?.value ?? ''
    const box = (name: string) => (form.querySelector(`input[name="${name}"]`) as HTMLInputElement).checked
    return { state: value('state'), day: value('day'), time: value('time'), lights: box('lights'), parking: box('parking') }
  })
}

const countLine = (page: Page) => page.locator('[data-finder-summary] > p').first()
const form = (page: Page) => page.getByRole('form', { name: content.finder.formLabel })
const radio = (page: Page, group: string, label: string) =>
  form(page).getByRole('group', { name: group }).getByRole('radio', { name: label, exact: true })
/** The visible segment (label) for a radio: the click target. */
const segment = (page: Page, group: string, label: string) =>
  form(page)
    .getByRole('group', { name: group })
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: label, exact: true }) })

async function expectScenario(page: Page, scenario: (typeof SCENARIOS)[keyof typeof SCENARIOS]) {
  await expect(countLine(page)).toHaveText(scenario.count)
  if (scenario.rows) expect(await rows(page)).toEqual(scenario.rows)
  expect(await checked(page)).toEqual(scenario.checked)
}

/** Resolve once a request has either completed or failed (e.g. was aborted). */
async function settled(page: Page, request: Request): Promise<void> {
  await Promise.race([
    request.response().then(() => undefined),
    page.waitForEvent('requestfailed', { predicate: (r) => r === request }).then(() => undefined),
  ])
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

const isRsc = (url: URL) => url.searchParams.has('_rsc')

test.describe('court finder', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('finder from a URL', async ({ page, browser, baseURL }) => {
    const { url } = SCENARIOS.filtered
    await page.goto(url)
    await expectScenario(page, SCENARIOS.filtered)
    await expect(page.locator('[data-court-id="redstone-park"]')).toBeVisible()

    // A reload renders the same rows server-side.
    await page.reload()
    await expectScenario(page, SCENARIOS.filtered)

    // The same link in a fresh context renders the same rows.
    const fresh = await browser.newContext({ baseURL })
    const other = await fresh.newPage()
    await other.goto(url)
    await expectScenario(other, SCENARIOS.filtered)
    await fresh.close()
  })

  test('comp 08: / shows the default rows, Church Square closed and Redstone absent', async ({ page }) => {
    await page.goto('/')
    await expectScenario(page, SCENARIOS.default)
    await expect(page.locator('[data-court-id="redstone-park"]')).toHaveCount(0)
    const clear = page.locator('#courts').getByRole('link', { name: content.finder.clear })
    await expect(clear).toHaveCount(1)
    await expect(clear).toHaveAttribute('href', '/#courts')
    await expect(page.locator('[data-finder-empty]')).toHaveCount(0)
  })

  test('comp 09: Saturday keeps Memorial Park as a closed row with its reason', async ({ page }) => {
    await page.goto(SCENARIOS.saturday.url)
    await expectScenario(page, SCENARIOS.saturday)
    const all = await rows(page)
    expect(all).toHaveLength(6)
    const memorial = all.find((r) => r.name === 'Memorial Park')!
    expect(memorial).toEqual({
      name: 'Memorial Park',
      meta: 'Santa Monica, CA · 6 courts · lights · free parking',
      status: 'Closed Saturday for resurfacing',
      badge: 'Closed',
      closed: true,
      chips: [],
    })
    for (const open of all.filter((r) => r.name !== 'Memorial Park')) {
      expect(open.closed).toBe(false)
      expect(open.chips.length).toBeGreaterThan(0)
      expect(open.badge).toBe(`${open.chips.length} open`)
    }
    await expect(page.locator('[data-court-id="memorial-park"]')).toHaveCSS('background-color', 'rgb(245, 247, 242)')
  })

  test('comp 11: nothing matches, then both Clear filters links reset to the default results', async ({ page }) => {
    for (const which of ['text link', 'button'] as const) {
      await page.goto(SCENARIOS.empty.url)
      await expectScenario(page, SCENARIOS.empty)
      await expect(page.getByText(content.finder.localNote)).toBeVisible()
      const empty = page.locator('[data-finder-empty]')
      await expect(empty.getByText(content.finder.emptyTitle)).toBeVisible()
      await expect(empty.getByText(content.finder.emptyBody)).toBeVisible()
      const button = empty.getByRole('link', { name: content.finder.clear })
      await expect(button).toHaveCSS('background-color', 'rgb(20, 83, 45)')
      const links = page.locator('#courts').getByRole('link', { name: content.finder.clear })
      await expect(links).toHaveCount(2)
      for (const link of await links.all()) await expect(link).toHaveAttribute('href', '/#courts')

      await (which === 'button' ? button : links.first()).click()
      await expect(page).toHaveURL(/\/#courts$/)
      await expectScenario(page, SCENARIOS.default)
    }
  })

  test('invalid query values fall back to the defaults', async ({ page }) => {
    await page.goto('/?state=TX&day=friday&time=noon&lights=yes&parking=0')
    await expectScenario(page, SCENARIOS.default)
  })

  test('a click changes the URL and rows in place, keeps scroll, focus and history', async ({ page }) => {
    await page.goto('/')
    await expect(countLine(page)).toHaveText(SCENARIOS.default.count)
    await page.evaluate(() => {
      ;(window as unknown as { __finderMarker: string }).__finderMarker = 'kept'
      document.getElementById('courts')!.scrollIntoView()
    })
    const before = await page.evaluate(() => ({ y: window.scrollY, length: history.length }))
    expect(before.y).toBeGreaterThan(0)

    await segment(page, content.finder.groups.state, content.finder.states.CO).click()
    await expect(page).toHaveURL(/\/\?state=CO&day=today&time=any$/)
    await expect(countLine(page)).toHaveText('1 court open today')
    expect((await rows(page)).map((r) => r.name)).toEqual(['Northridge Park'])

    const after = await page.evaluate(() => ({
      marker: (window as unknown as { __finderMarker?: string }).__finderMarker,
      y: window.scrollY,
      length: history.length,
      focused: (document.activeElement as HTMLInputElement | null)?.value,
      name: (document.activeElement as HTMLInputElement | null)?.name,
    }))
    expect(after.marker).toBe('kept')
    expect(Math.abs(after.y - before.y)).toBeLessThan(5)
    expect(after.length).toBe(before.length)
    expect([after.name, after.focused]).toEqual(['state', 'CO'])
    expect(await checked(page)).toEqual({ ...SCENARIOS.default.checked, state: 'CO' })
  })

  test('the keyboard changes a radio group and focus stays on the new radio', async ({ page }) => {
    await page.goto('/')
    await expect(countLine(page)).toHaveText(SCENARIOS.default.count)
    await page.evaluate(() => {
      ;(window as unknown as { __finderMarker: string }).__finderMarker = 'kept'
    })
    await radio(page, content.finder.groups.day, content.finder.days.today).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(/\/\?state=all&day=tomorrow&time=any$/)
    await expect(countLine(page)).toHaveText('6 courts open tomorrow')
    expect(await page.evaluate(() => (window as unknown as { __finderMarker?: string }).__finderMarker)).toBe('kept')
    await expect(radio(page, content.finder.groups.day, content.finder.days.tomorrow)).toBeFocused()
    await expect(radio(page, content.finder.groups.day, content.finder.days.tomorrow)).toBeChecked()
  })

  test('checkboxes add lights=1 and parking=1 only while checked', async ({ page }) => {
    await page.goto('/')
    await expect(countLine(page)).toHaveText(SCENARIOS.default.count)
    const lights = form(page).getByRole('checkbox', { name: content.finder.lights })
    const parking = form(page).getByRole('checkbox', { name: content.finder.parking })

    await lights.click()
    await expect(page).toHaveURL(/\/\?state=all&day=today&time=any&lights=1$/)
    await expect(countLine(page)).toHaveText('4 courts open today')
    await parking.click()
    await expect(page).toHaveURL(/\/\?state=all&day=today&time=any&lights=1&parking=1$/)
    await expect(countLine(page)).toHaveText('2 courts open today')
    expect((await rows(page)).map((r) => r.name)).toEqual(['Northridge Park', 'Memorial Park'])
    await lights.click()
    await expect(page).toHaveURL(/\/\?state=all&day=today&time=any&parking=1$/)
    await expect(lights).toBeFocused()
    expect(await checked(page)).toEqual({ ...SCENARIOS.default.checked, parking: true })
  })

  test('rapid toggles end with rows and controls that match the final URL', async ({ page }) => {
    await page.goto('/')
    await expect(countLine(page)).toHaveText(SCENARIOS.default.count)
    // Hold the CA navigation's response so it lands after the newer NJ one.
    await page.route(
      (url) => isRsc(url) && url.searchParams.get('state') === 'CA',
      async (route) => {
        await new Promise((r) => setTimeout(r, 1500))
        await route.continue().catch(() => undefined)
      },
    )
    const caRequest = page.waitForRequest((r) => {
      const url = new URL(r.url())
      return isRsc(url) && url.searchParams.get('state') === 'CA'
    })
    const state = content.finder.groups.state
    await segment(page, state, content.finder.states.CO).click()
    await segment(page, state, content.finder.states.CA).click()
    const delayed = await caRequest
    await segment(page, state, content.finder.states.NJ).click()
    await form(page).getByRole('checkbox', { name: content.finder.lights }).click()

    await expect(page).toHaveURL(/\/\?state=NJ&day=today&time=any&lights=1$/)
    await expect(countLine(page)).toHaveText('1 court open today')
    await settled(page, delayed)

    await expect(page).toHaveURL(/\/\?state=NJ&day=today&time=any&lights=1$/)
    await expect(countLine(page)).toHaveText('1 court open today')
    expect((await rows(page)).map((r) => r.name)).toEqual(['Pier A Park'])
    expect(await checked(page)).toEqual({ state: 'NJ', day: 'today', time: 'any', lights: true, parking: false })
  })

  test('Back and Forward restore both the results and the checked controls', async ({ page }) => {
    await page.goto(SCENARIOS.saturday.url)
    await expectScenario(page, SCENARIOS.saturday)
    await page.goto('/?state=CO')
    await expect(countLine(page)).toHaveText('1 court open today')
    expect(await checked(page)).toEqual({ ...SCENARIOS.default.checked, state: 'CO' })

    await page.goBack()
    await expect(page).toHaveURL(/\/\?day=sat$/)
    await expectScenario(page, SCENARIOS.saturday)
    await page.goForward()
    await expect(page).toHaveURL(/\/\?state=CO$/)
    await expect(countLine(page)).toHaveText('1 court open today')
    expect(await checked(page)).toEqual({ ...SCENARIOS.default.checked, state: 'CO' })
  })

  test('Back after in-place filter changes restores the earlier controls', async ({ page }) => {
    await page.goto(SCENARIOS.saturday.url)
    await expectScenario(page, SCENARIOS.saturday)
    await page.goto('/')
    await expectScenario(page, SCENARIOS.default)
    await segment(page, content.finder.groups.time, content.finder.times.eve).click()
    await expect(page).toHaveURL(/\/\?state=all&day=today&time=eve$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/\?day=sat$/)
    await expectScenario(page, SCENARIOS.saturday)
  })

  test('Clear filters overrides a pending submission', async ({ page }) => {
    await page.goto('/?state=CO&day=tomorrow')
    await expectScenario(page, SCENARIOS.filtered)
    await page.route(
      (url) => isRsc(url) && url.searchParams.get('time') === 'pm',
      async (route) => {
        await new Promise((r) => setTimeout(r, 1500))
        await route.continue().catch(() => undefined)
      },
    )
    const pending = page.waitForRequest((r) => {
      const url = new URL(r.url())
      return isRsc(url) && url.searchParams.get('time') === 'pm'
    })
    await segment(page, content.finder.groups.time, content.finder.times.pm).click()
    await pending
    await page.locator('#courts').getByRole('link', { name: content.finder.clear }).first().click()
    await expect(page).toHaveURL(/\/#courts$/)
    await expectScenario(page, SCENARIOS.default)
  })

  test('the form and the polite count region update in place', async ({ page }) => {
    await page.goto('/')
    await expect(countLine(page)).toHaveText(SCENARIOS.default.count)
    await page.evaluate(() => {
      const tag = (el: Element | null, key: string) => {
        if (el) (el as unknown as Record<string, boolean>)[key] = true
      }
      tag(document.querySelector('form[data-finder-form]'), '__finderForm')
      tag(document.querySelector('[data-finder-summary]'), '__finderSummary')
    })
    await segment(page, content.finder.groups.state, content.finder.states.NJ).click()
    await expect(countLine(page)).toHaveText('1 court open today')
    const kept = await page.evaluate(() => ({
      form: Boolean((document.querySelector('form[data-finder-form]') as unknown as Record<string, boolean>)?.__finderForm),
      summary: Boolean((document.querySelector('[data-finder-summary]') as unknown as Record<string, boolean>)?.__finderSummary),
    }))
    expect(kept).toEqual({ form: true, summary: true })
    const region = page.locator('[data-finder-summary]')
    await expect(region).toHaveAttribute('aria-live', 'polite')
    await expect(region.getByRole('link')).toHaveCount(0)
  })

  test('controls are labelled, grouped, at least 44px tall and show the focus ring', async ({ page }) => {
    await page.goto('/')
    await expect(countLine(page)).toHaveText(SCENARIOS.default.count)
    const f = form(page)
    const groups = [content.finder.groups.state, content.finder.groups.day, content.finder.groups.time, content.finder.groups.mustHave]
    for (const name of groups) await expect(f.getByRole('group', { name })).toBeVisible()
    for (const [group, labels] of [
      [content.finder.groups.state, Object.values(content.finder.states)],
      [content.finder.groups.day, Object.values(content.finder.days)],
      [content.finder.groups.time, Object.values(content.finder.times)],
    ] as const) {
      for (const label of labels) await expect(radio(page, group, label)).toHaveCount(1)
    }
    for (const label of [content.finder.lights, content.finder.parking]) {
      await expect(f.getByRole('group', { name: content.finder.groups.mustHave }).getByRole('checkbox', { name: label })).toHaveCount(1)
    }

    const heights = await f.locator('label').evaluateAll((labels) => labels.map((l) => l.getBoundingClientRect().height))
    expect(heights).toHaveLength(13)
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(44)

    // Keyboard focus shows the 3px blue ring on a 44px-tall target.
    await radio(page, content.finder.groups.state, content.finder.states.all).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement
      const style = getComputedStyle(el)
      return {
        name: (el as HTMLInputElement).name,
        outline: `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`,
        offset: style.outlineOffset,
        height: el.getBoundingClientRect().height,
      }
    })
    expect(focused).toEqual({ name: 'state', outline: '3px solid rgb(37, 99, 235)', offset: '2px', height: expect.any(Number) })
    expect(focused.height).toBeGreaterThanOrEqual(44)

    await f.getByRole('checkbox', { name: content.finder.lights }).focus()
    await page.keyboard.press('Shift')
    const box = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement
      const style = getComputedStyle(el)
      return { outline: `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`, height: el.getBoundingClientRect().height }
    })
    expect(box.outline).toBe('3px solid rgb(37, 99, 235)')
    expect(box.height).toBeGreaterThanOrEqual(44)
  })
})

test.describe('court finder without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } })

  for (const [name, scenario] of Object.entries(SCENARIOS)) {
    test(`${name}: ${scenario.url} renders the same rows as with JavaScript`, async ({ page }) => {
      await page.goto(scenario.url)
      await expect(form(page)).toBeVisible()
      await expect(page.locator('[data-finder-skeleton]').first()).toBeHidden()
      await expectScenario(page, scenario)
      for (const row of await page.locator('[data-court-id]').all()) await expect(row).toBeVisible()
      await expect(page.getByRole('button', { name: content.finder.submitNoScript })).toBeVisible()
    })
  }

  test('choosing filters and pressing Show courts submits a plain GET with the same rows', async ({ page }) => {
    await page.goto('/')
    await expectScenario(page, SCENARIOS.default)
    // The finder sits between its heading and How it works.
    const heading = await page.locator('#courts-heading').boundingBox()
    const formBox = await form(page).boundingBox()
    const how = await page.locator('#how').boundingBox()
    expect(formBox!.y).toBeGreaterThan(heading!.y)
    expect(formBox!.y).toBeLessThan(how!.y)

    await segment(page, content.finder.groups.state, content.finder.states.CO).click()
    await segment(page, content.finder.groups.day, content.finder.days.tomorrow).click()
    await page.getByRole('button', { name: content.finder.submitNoScript }).click()
    await expect(page).toHaveURL(/\/\?state=CO&day=tomorrow&time=any$/)
    await expect(countLine(page)).toHaveText(SCENARIOS.filtered.count)
    expect(await rows(page)).toEqual(SCENARIOS.filtered.rows)
    expect(await checked(page)).toEqual(SCENARIOS.filtered.checked)
  })

  test('no sideways scroll from 320px to 1280px', async ({ page }) => {
    for (const width of [320, 390, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(SCENARIOS.saturday.url)
      await expect(form(page)).toBeVisible()
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      expect(scrollWidth, `${width}px`).toBeLessThanOrEqual(innerWidth)
    }
  })
})

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`finder screenshots at ${viewport.width}px`, () => {
    test.use({ viewport })

    test('comps 08–11 finder regions', async ({ page }, testInfo) => {
      for (const [name, scenario] of Object.entries(SCENARIOS)) {
        await page.goto(scenario.url)
        await expect(countLine(page)).toHaveText(scenario.count)
        const shot = await page.locator('#courts').screenshot({ animations: 'disabled' })
        expect(shot.byteLength).toBeGreaterThan(0)
        await testInfo.attach(`finder-${name}-${viewport.width}.png`, { body: shot, contentType: 'image/png' })
      }
    })

    test('no sideways scroll on any finder state', async ({ page }) => {
      for (const scenario of Object.values(SCENARIOS)) {
        await page.goto(scenario.url)
        await expect(countLine(page)).toHaveText(scenario.count)
        const { scrollWidth, innerWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }))
        expect(scrollWidth).toBeLessThanOrEqual(innerWidth)
      }
    })
  })
}
