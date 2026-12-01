// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from 'vitest'
import type { Court } from '@/lib/schedule'
import type { Forecast } from '@/lib/weather'

const state = vi.hoisted(() => ({
  courts: null as Court[] | null,
  getForecast: null as null | ((cityKey: string, lat: number, lon: number, instant: Date) => Promise<Forecast>),
}))

vi.mock('@/lib/courts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/courts')>()
  return { ...actual, getCourts: () => state.courts ?? actual.getCourts() }
})

vi.mock('@/lib/weather', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/weather')>()
  return {
    ...actual,
    getForecast: vi.fn((cityKey: string, lat: number, lon: number, instant: Date) => {
      if (!state.getForecast) throw new Error('getForecast not stubbed')
      return state.getForecast(cityKey, lat, lon, instant)
    }),
  }
})

import { getCourts } from '@/lib/courts'
import { getConditions } from '@/lib/conditions'
import { WeatherError, getForecast } from '@/lib/weather'

const RALLY_NOW = new Date('2026-11-17T17:40:00-07:00')

const VALUES = {
  CO: { tempF: 41, windMph: 14, rainPct: 10 },
  CA: { tempF: 66, windMph: 8, rainPct: 0 },
  NJ: { tempF: 47, windMph: 9, rainPct: 70 },
} as const
const OFFSETS = { CO: '-07:00', CA: '-08:00', NJ: '-05:00' } as const

/** Hourly periods 16..24 Nov 2026 local for a city, like the ok stub. */
function forecastFor(city: keyof typeof VALUES, fetchedAt = '2026-11-18T00:40:00.000Z'): Forecast {
  const periods = []
  const first = Date.parse(`2026-11-16T00:00:00${OFFSETS[city]}`)
  for (let i = 0; i < 192; i += 1) {
    periods.push({
      start: new Date(first + i * 3_600_000).toISOString(),
      end: new Date(first + (i + 1) * 3_600_000).toISOString(),
      ...VALUES[city],
    })
  }
  return { periods, fetchedAt }
}

let errorLog: MockInstance<typeof console.error>

beforeEach(() => {
  state.courts = null
  state.getForecast = async (cityKey) => forecastFor(cityKey as keyof typeof VALUES)
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.mocked(getForecast).mockClear()
})

describe('getConditions', () => {
  test('three cities in CO, CA, NJ order with the comp 04 values and internal fields', async () => {
    const entries = await getConditions(RALLY_NOW)
    expect(entries).toEqual([
      {
        city: 'Highlands Ranch',
        state: 'CO',
        available: true,
        nextOpen: { courtId: 'northridge-park', courtName: 'Northridge Park', time: '2026-11-17T18:00:00-07:00' },
        tempF: 41,
        windMph: 14,
        rainPct: 10,
        verdict: 'breezy',
        updatedAt: '2026-11-17T17:40:00-07:00',
        timeZone: 'America/Denver',
        checkedAt: '2026-11-17T17:40:00-07:00',
      },
      {
        city: 'Santa Monica',
        state: 'CA',
        available: true,
        nextOpen: { courtId: 'ocean-park', courtName: 'Ocean Park', time: '2026-11-17T17:00:00-08:00' },
        tempF: 66,
        windMph: 8,
        rainPct: 0,
        verdict: 'playable',
        updatedAt: '2026-11-17T16:40:00-08:00',
        timeZone: 'America/Los_Angeles',
        checkedAt: '2026-11-17T16:40:00-08:00',
      },
      {
        city: 'Hoboken',
        state: 'NJ',
        available: true,
        nextOpen: { courtId: 'pier-a-park', courtName: 'Pier A Park', time: '2026-11-17T20:30:00-05:00' },
        tempF: 47,
        windMph: 9,
        rainPct: 70,
        verdict: 'not_today',
        updatedAt: '2026-11-17T19:40:00-05:00',
        timeZone: 'America/New_York',
        checkedAt: '2026-11-17T19:40:00-05:00',
      },
    ])
    expect(errorLog).not.toHaveBeenCalled()
  })

  test("loads each city's next open court coordinates with the request instant", async () => {
    await getConditions(RALLY_NOW)
    expect(vi.mocked(getForecast).mock.calls).toEqual([
      ['CO', 39.548, -104.969, RALLY_NOW],
      ['CA', 34.0063, -118.4823, RALLY_NOW],
      ['NJ', 40.737, -74.0283, RALLY_NOW],
    ])
  })

  test('the three cities load concurrently', async () => {
    const started: string[] = []
    const release: Array<() => void> = []
    state.getForecast = (cityKey) => {
      started.push(cityKey)
      return new Promise((resolve) => release.push(() => resolve(forecastFor(cityKey as keyof typeof VALUES))))
    }
    const pending = getConditions(RALLY_NOW)
    await vi.waitFor(() => expect(started).toEqual(['CO', 'CA', 'NJ']))
    release.forEach((r) => r())
    expect((await pending).every((e) => e.available)).toBe(true)
  })

  test('one failing city stays isolated; the others keep their values; one safe log line', async () => {
    state.getForecast = async (cityKey) => {
      if (cityKey === 'NJ') {
        throw new WeatherError('http', 'NWS points returned HTTP 500', {
          cause: new Error('upstream body at http://127.0.0.1:4010/points/40.7370,-74.0283'),
        })
      }
      return forecastFor(cityKey as keyof typeof VALUES)
    }
    const entries = await getConditions(RALLY_NOW)
    expect(entries.map((e) => [e.state, e.available])).toEqual([
      ['CO', true],
      ['CA', true],
      ['NJ', false],
    ])
    expect(entries[2]).toMatchObject({
      tempF: null,
      windMph: null,
      rainPct: null,
      verdict: null,
      updatedAt: null,
      nextOpen: { courtId: 'pier-a-park', time: '2026-11-17T20:30:00-05:00' },
    })
    expect(errorLog).toHaveBeenCalledTimes(1)
    expect(errorLog).toHaveBeenCalledWith('[conditions] weather unavailable', { city: 'Hoboken', category: 'http' })
    const logged = JSON.stringify(errorLog.mock.calls)
    expect(logged).not.toContain('http://')
    expect(logged).not.toContain('upstream body')
  })

  test('a timed-out city is unavailable with its next slot kept; other cities still load', async () => {
    state.getForecast = async (cityKey) => {
      if (cityKey === 'CO') throw new WeatherError('timeout', 'NWS points request timed out')
      return forecastFor(cityKey as keyof typeof VALUES)
    }
    const entries = await getConditions(RALLY_NOW)
    expect(entries[0]).toMatchObject({ available: false, nextOpen: { courtId: 'northridge-park' }, verdict: null })
    expect(entries[1].available).toBe(true)
    expect(entries[2].available).toBe(true)
    expect(errorLog).toHaveBeenCalledWith('[conditions] weather unavailable', { city: 'Highlands Ranch', category: 'timeout' })
  })

  test('every city failing still resolves (never rejects) with every next slot kept', async () => {
    state.getForecast = async () => {
      throw new Error('anything at all')
    }
    const entries = await getConditions(RALLY_NOW)
    expect(entries.map((e) => [e.available, e.nextOpen?.courtId])).toEqual([
      [false, 'northridge-park'],
      [false, 'ocean-park'],
      [false, 'pier-a-park'],
    ])
    expect(errorLog).toHaveBeenCalledTimes(3)
    expect(errorLog.mock.calls.map((c) => (c[1] as { category: string }).category)).toEqual(['unexpected', 'unexpected', 'unexpected'])
  })

  test('a slot outside the forecast coverage is unavailable and not logged', async () => {
    state.getForecast = async (cityKey) => {
      const f = forecastFor(cityKey as keyof typeof VALUES)
      return { ...f, periods: f.periods.slice(0, 24) } // 16 Nov only
    }
    const entries = await getConditions(RALLY_NOW)
    expect(entries.every((e) => !e.available && e.nextOpen !== null && e.tempF === null)).toBe(true)
    expect(errorLog).not.toHaveBeenCalled()
  })

  test('period selection: start <= slot < end', async () => {
    // Northridge's slot is 18:00 MT = 01:00Z on 18 Nov.
    const at = Date.parse('2026-11-18T01:00:00Z')
    const p = (start: number, end: number, tempF: number) => ({
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      tempF,
      windMph: 5,
      rainPct: 0,
    })
    state.getForecast = async () => ({
      fetchedAt: '2026-11-18T00:40:00.000Z',
      periods: [p(at - 3_600_000, at, 50), p(at, at + 3_600_000, 60), p(at + 3_600_000, at + 7_200_000, 70)],
    })
    const [co] = await getConditions(RALLY_NOW)
    expect(co.tempF).toBe(60)
  })

  test('updatedAt is the fetch time in the city zone', async () => {
    state.getForecast = async (cityKey) => forecastFor(cityKey as keyof typeof VALUES, '2026-11-18T00:35:12.000Z')
    const entries = await getConditions(RALLY_NOW)
    expect(entries.map((e) => e.updatedAt)).toEqual([
      '2026-11-17T17:35:12-07:00',
      '2026-11-17T16:35:12-08:00',
      '2026-11-17T19:35:12-05:00',
    ])
  })

  test('nextOpen null makes no fetch and is not logged', async () => {
    const empty = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }
    state.courts = getCourts().map((c) => (c.city === 'Hoboken' ? { ...c, slots: empty } : c))
    const entries = await getConditions(RALLY_NOW)
    expect(entries[2]).toEqual({
      city: 'Hoboken',
      state: 'NJ',
      available: false,
      nextOpen: null,
      tempF: null,
      windMph: null,
      rainPct: null,
      verdict: null,
      updatedAt: null,
      timeZone: 'America/New_York',
      checkedAt: '2026-11-17T19:40:00-05:00',
    })
    expect(vi.mocked(getForecast).mock.calls.map((c) => c[0])).toEqual(['CO', 'CA'])
    expect(errorLog).not.toHaveBeenCalled()
  })
})
