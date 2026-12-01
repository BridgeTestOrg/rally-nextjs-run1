import { describe, expect, test } from 'vitest'
import { render, within } from '@testing-library/react'
import type { ConditionsEntry } from '@/lib/conditions'
import { LiveCard } from '@/app/_sections/live/LiveCard'
import { LiveSkeleton } from '@/app/_sections/live/LiveSkeleton'
import { Notice } from '@/app/_sections/live/Notice'
import { nextOpenText, stampText } from '@/app/_sections/live/stamp'
import { content } from '@/lib/content'

// The comps' clock: Tue 17 Nov 2026, 5:40 pm in Denver. Every expectation
// below names its zone, so the runner's TZ never matters.
const INSTANT = new Date('2026-11-17T17:40:00-07:00')
const MINUTE = 60_000

function minutesBefore(instant: Date, minutes: number): string {
  return new Date(instant.getTime() - minutes * MINUTE).toISOString()
}

function entry(overrides: Partial<ConditionsEntry> = {}): ConditionsEntry {
  return {
    city: 'Highlands Ranch',
    state: 'CO',
    available: true,
    nextOpen: {
      courtId: 'northridge-park',
      courtName: 'Northridge Park',
      time: '2026-11-17T18:00:00-07:00',
    },
    tempF: 41,
    windMph: 14,
    rainPct: 10,
    verdict: 'breezy',
    updatedAt: INSTANT.toISOString(),
    timeZone: 'America/Denver',
    checkedAt: INSTANT.toISOString(),
    ...overrides,
  }
}

function unavailable(overrides: Partial<ConditionsEntry> = {}): ConditionsEntry {
  return entry({
    available: false,
    tempF: null,
    windMph: null,
    rainPct: null,
    verdict: null,
    updatedAt: null,
    ...overrides,
  })
}

describe('stampText', () => {
  test('a fetch at the current instant reads "updated just now"', () => {
    expect(stampText([entry()], INSTANT)).toBe('National Weather Service · updated just now')
  })

  test('a fetch 5 minutes old reads "updated 5 min ago"', () => {
    expect(stampText([entry({ updatedAt: minutesBefore(INSTANT, 5) })], INSTANT)).toBe(
      'National Weather Service · updated 5 min ago',
    )
  })

  test('partial minutes round down', () => {
    const updatedAt = new Date(INSTANT.getTime() - 59_999).toISOString()
    expect(stampText([entry({ updatedAt })], INSTANT)).toBe('National Weather Service · updated just now')
  })

  test('mixed ages use the oldest available forecast', () => {
    const entries = [
      entry({ updatedAt: minutesBefore(INSTANT, 2) }),
      entry({ state: 'CA', updatedAt: minutesBefore(INSTANT, 7) }),
      entry({ state: 'NJ', updatedAt: minutesBefore(INSTANT, 4) }),
    ]
    expect(stampText(entries, INSTANT)).toBe('National Weather Service · updated 7 min ago')
  })

  test('unavailable cities do not count toward the age', () => {
    const entries = [
      entry({ updatedAt: minutesBefore(INSTANT, 1) }),
      unavailable({ state: 'NJ', checkedAt: minutesBefore(INSTANT, 30) }),
    ]
    expect(stampText(entries, INSTANT)).toBe('National Weather Service · updated 1 min ago')
  })

  test('a forecast stamped in the future clamps to "just now"', () => {
    const updatedAt = new Date(INSTANT.getTime() + 3 * MINUTE).toISOString()
    expect(stampText([entry({ updatedAt })], INSTANT)).toBe('National Weather Service · updated just now')
  })

  test('all unavailable reads "last checked" from the newest check', () => {
    const entries = [
      unavailable({ checkedAt: minutesBefore(INSTANT, 9) }),
      unavailable({ state: 'CA', checkedAt: minutesBefore(INSTANT, 5) }),
      unavailable({ state: 'NJ', checkedAt: minutesBefore(INSTANT, 12) }),
    ]
    expect(stampText(entries, INSTANT)).toBe('National Weather Service · last checked 5 min ago')
  })

  test('all unavailable at the current instant reads "last checked 0 min ago"', () => {
    expect(stampText([unavailable(), unavailable({ state: 'NJ' })], INSTANT)).toBe(
      'National Weather Service · last checked 0 min ago',
    )
  })

  test('no entries at all (a rejected load) uses the instant as the check time', () => {
    expect(stampText([], INSTANT)).toBe('National Weather Service · last checked 0 min ago')
  })
})

describe('nextOpenText', () => {
  const court = (courtName: string, time: string) => ({ courtId: 'court', courtName, time })

  test('a slot later today', () => {
    expect(nextOpenText(court('Northridge Park', '2026-11-17T18:00:00-07:00'), 'America/Denver', INSTANT)).toBe(
      'Next open: Northridge Park, 6:00 pm',
    )
  })

  test('a slot tomorrow', () => {
    expect(nextOpenText(court('Northridge Park', '2026-11-18T07:30:00-07:00'), 'America/Denver', INSTANT)).toBe(
      'Next open: Northridge Park, tomorrow 7:30 am',
    )
  })

  test('a slot on a later day names the weekday', () => {
    expect(nextOpenText(court('Northridge Park', '2026-11-21T09:00:00-07:00'), 'America/Denver', INSTANT)).toBe(
      'Next open: Northridge Park, Saturday 9:00 am',
    )
  })

  test('no slot in the coming week', () => {
    expect(nextOpenText(null, 'America/Denver', INSTANT)).toBe('No open slots in the next week')
  })

  test('the same instant is "tomorrow" in New York but still "today" in Los Angeles', () => {
    // 04:30Z is 11:30 pm Tue in New York and 8:30 pm Tue in Los Angeles;
    // 05:30Z is 12:30 am Wed in New York and 9:30 pm Tue in Los Angeles.
    const instant = new Date('2026-11-18T04:30:00Z')
    const slot = '2026-11-18T05:30:00Z'
    expect(nextOpenText(court('Pier A Park', slot), 'America/New_York', instant)).toBe(
      'Next open: Pier A Park, tomorrow 12:30 am',
    )
    expect(nextOpenText(court('Ocean Park', slot), 'America/Los_Angeles', instant)).toBe(
      'Next open: Ocean Park, 9:30 pm',
    )
  })

  test('across the DST change, a 25-hour gap is still "tomorrow"', () => {
    // New York falls back on Sun 1 Nov 2026.
    const instant = new Date('2026-10-31T23:30:00-04:00')
    expect(nextOpenText(court('Pier A Park', '2026-11-01T23:30:00-05:00'), 'America/New_York', instant)).toBe(
      'Next open: Pier A Park, tomorrow 11:30 pm',
    )
  })

  test('across the year boundary, 1 Jan is "tomorrow" on 31 Dec', () => {
    const instant = new Date('2026-12-31T22:00:00-05:00')
    expect(nextOpenText(court('Pier A Park', '2027-01-01T08:00:00-05:00'), 'America/New_York', instant)).toBe(
      'Next open: Pier A Park, tomorrow 8:00 am',
    )
  })
})

describe('LiveCard', () => {
  function renderCard(e: ConditionsEntry) {
    const { container } = render(
      <ul>
        <LiveCard entry={e} instant={INSTANT} />
      </ul>,
    )
    return container.querySelector('li')!
  }

  test('an available city shows local time, verdict badge, stats and the next-open line', () => {
    const card = renderCard(entry())
    const view = within(card)
    expect(view.getByRole('heading', { level: 3 }).textContent).toBe('Highlands Ranch, CO')
    expect(view.getByText('5:40 pm local time')).toBeTruthy()
    const badge = card.querySelector('[data-variant]')!
    expect(badge.getAttribute('data-variant')).toBe('breezy')
    expect(badge.textContent).toBe('Breezy')
    const stats = [...card.querySelectorAll('dl > div')].map((d) => [
      d.querySelector('dt')!.textContent,
      d.querySelector('dd')!.textContent,
    ])
    expect(stats).toEqual([
      ['Temp', '41°'],
      ['Wind', '14 mph'],
      ['Rain', '10%'],
    ])
    expect(view.getByText('Next open: Northridge Park, 6:00 pm')).toBeTruthy()
    expect(card.textContent).not.toContain(content.live.cityUnavailableNote)
  })

  test('not_today uses the "Not today" label, the city zone, and keeps a 0% rain stat', () => {
    const card = renderCard(
      entry({
        city: 'Hoboken',
        state: 'NJ',
        verdict: 'not_today',
        rainPct: 0,
        timeZone: 'America/New_York',
        nextOpen: { courtId: 'pier-a-park', courtName: 'Pier A Park', time: '2026-11-17T20:30:00-05:00' },
      }),
    )
    expect(card.querySelector('[data-variant]')!.getAttribute('data-variant')).toBe('not_today')
    expect(card.querySelector('[data-variant]')!.textContent).toBe('Not today')
    expect(within(card).getByText('7:40 pm local time')).toBeTruthy()
    expect(within(card).getByText('0%')).toBeTruthy()
    expect(within(card).getByText('Next open: Pier A Park, 8:30 pm')).toBeTruthy()
  })

  test('an unavailable city with a known slot shows the message and note, and no stats or badge', () => {
    const card = renderCard(
      unavailable({
        city: 'Hoboken',
        state: 'NJ',
        timeZone: 'America/New_York',
        nextOpen: { courtId: 'pier-a-park', courtName: 'Pier A Park', time: '2026-11-17T20:30:00-05:00' },
      }),
    )
    const view = within(card)
    expect(view.getByRole('heading', { level: 3 }).textContent).toBe('Hoboken, NJ')
    expect(view.getByText('7:40 pm local time')).toBeTruthy()
    expect(view.getByText('Conditions unavailable for Hoboken right now.')).toBeTruthy()
    expect(view.getByText('Courts are still bookable.')).toBeTruthy()
    expect(card.querySelector('[data-variant]')).toBeNull()
    expect(card.querySelector('dl')).toBeNull()
    expect(card.textContent).not.toContain('Next open')
  })

  test('a city with no open slot shows the no-slot wording only', () => {
    const card = renderCard(unavailable({ nextOpen: null }))
    const view = within(card)
    expect(view.getByText('5:40 pm local time')).toBeTruthy()
    expect(view.getByText('No open slots in the next week')).toBeTruthy()
    expect(card.querySelector('[data-variant]')).toBeNull()
    expect(card.querySelector('dl')).toBeNull()
    expect(card.textContent).not.toContain(content.live.cityUnavailableNote)
    expect(card.textContent).not.toContain('Conditions unavailable')
  })
})

describe('LiveSkeleton', () => {
  test('a busy grid of three hidden placeholder cards, with the loading line outside it', () => {
    const { container } = render(<LiveSkeleton />)
    const grid = container.querySelector('[aria-busy="true"]')!
    expect(grid).toBeTruthy()
    const cards = grid.querySelectorAll(':scope > li')
    expect(cards).toHaveLength(3)
    for (const card of cards) expect(card.getAttribute('aria-hidden')).toBe('true')
    expect(grid.textContent).toBe('')

    const loading = within(container as HTMLElement).getByText('Loading live conditions…')
    expect(grid.contains(loading)).toBe(false)
    expect(loading.closest('[aria-hidden="true"]')).toBeNull()

    // Every shimmer block sits inside a hidden card.
    const shimmer = container.querySelectorAll('[data-live-shimmer]')
    expect(shimmer.length).toBeGreaterThan(0)
    for (const block of shimmer) expect(block.closest('[aria-hidden="true"]')).not.toBeNull()
  })
})

describe('Notice', () => {
  test('a decorative icon, the bold title and the body copy', () => {
    const { container } = render(<Notice />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('alt')).toBe('')
    expect(img.getAttribute('width')).toBe('28')
    expect(img.getAttribute('height')).toBe('28')
    const view = within(container as HTMLElement)
    expect(view.getByText('Live conditions are unavailable right now.')).toBeTruthy()
    expect(
      view.getByText("Courts are still bookable. Check the sky before you go. We'll try again in a minute."),
    ).toBeTruthy()
    expect(container.querySelectorAll('li')).toHaveLength(0)
  })
})
