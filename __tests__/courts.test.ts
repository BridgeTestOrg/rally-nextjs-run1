// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { courtsApi, getCourts, openingHours, validateCourtsData } from '@/lib/courts'
import { parseFilters } from '@/lib/filters'

const RALLY_NOW = new Date('2026-11-17T17:40:00-07:00')

// Read as text: only lib/courts.ts may import the court file.
const RAW_TEXT = readFileSync(path.resolve('data/courts.json'), 'utf8')

// A loosely typed, deep copy of the real file, so a test can break one field.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Mutable = any

/** A deep, independent copy of the real file to break in one place. */
function copy(): Mutable {
  return JSON.parse(RAW_TEXT)
}

afterEach(() => {
  vi.doUnmock('@/data/courts.json')
  vi.resetModules()
})

describe('getCourts', () => {
  test('six validated courts in file order', () => {
    expect(getCourts().map((c) => c.id)).toEqual([
      'northridge-park',
      'redstone-park',
      'ocean-park',
      'memorial-park',
      'pier-a-park',
      'church-square-park',
    ])
    expect(getCourts()[0].timezone).toBe('America/Denver')
  })

  test('exports the openingHours block', () => {
    expect(openingHours).toEqual({
      withLights: { open: '07:00', close: '22:00' },
      withoutLights: { open: '07:00', close: '19:00' },
    })
  })
})

describe('validateCourtsData', () => {
  test('accepts the real file', () => {
    expect(validateCourtsData(copy()).courts).toHaveLength(6)
  })

  test('a slot at opening is valid', () => {
    const data = copy()
    data.courts[1].slots.mon = ['07:00']
    expect(() => validateCourtsData(data)).not.toThrow()
  })

  test('a slot at closing is rejected, naming the court and weekday', () => {
    const data = copy()
    data.courts[1].slots.wed = ['19:00'] // Redstone, no lights: closes 19:00
    expect(() => validateCourtsData(data)).toThrow(/redstone-park.*slots\.wed.*19:00/)
    const lit = copy()
    lit.courts[0].slots.fri = ['22:00']
    expect(() => validateCourtsData(lit)).toThrow(/northridge-park.*slots\.fri.*22:00/)
  })

  test('a slot before opening is rejected', () => {
    const data = copy()
    data.courts[0].slots.sun = ['06:59']
    expect(() => validateCourtsData(data)).toThrow(/northridge-park.*slots\.sun.*06:59/)
  })

  test('an openingHours block that disagrees with the schedule rule is rejected', () => {
    const data = copy()
    data.openingHours.withLights.close = '23:00'
    expect(() => validateCourtsData(data)).toThrow(/openingHours\.withLights/)
    const other = copy()
    other.openingHours.withoutLights.open = '06:00'
    expect(() => validateCourtsData(other)).toThrow(/openingHours\.withoutLights/)
  })

  test('malformed HH:MM values are rejected', () => {
    for (const bad of ['7:00', '24:00', '12:60', '1200', 900]) {
      const data = copy()
      data.courts[0].slots.mon = [bad]
      expect(() => validateCourtsData(data), String(bad)).toThrow(/northridge-park.*slots\.mon/)
    }
  })

  test('invalid closure dates are rejected', () => {
    for (const bad of ['2026-02-30', '2026-13-01', '21 Nov 2026', '']) {
      const data = copy()
      data.courts[3].closures = [{ date: bad, reason: 'resurfacing' }]
      expect(() => validateCourtsData(data), bad).toThrow(/memorial-park.*closures\[0\]/)
    }
    const noReason = copy()
    noReason.courts[3].closures = [{ date: '2026-11-21' }]
    expect(() => validateCourtsData(noReason)).toThrow(/closures\[0\]/)
  })

  test('shape problems are rejected with the court named', () => {
    const cases: Array<[(d: Mutable) => void, RegExp]> = [
      [(d) => (d.courts[0].timezone = 'Mars/Olympus'), /northridge-park.*timezone/],
      [(d) => (d.courts[0].lat = 123), /northridge-park.*lat/],
      [(d) => (d.courts[0].lon = Number.NaN), /northridge-park.*lon/],
      [(d) => (d.courts[0].courts = 0), /northridge-park.*courts/],
      [(d) => (d.courts[0].lights = 'yes'), /northridge-park.*lights/],
      [(d) => (d.courts[0].parking = 1), /northridge-park.*parking/],
      [(d) => (d.courts[0].state = 'CA'), /northridge-park.*state/],
      [(d) => (d.courts[0].city = 'Denver'), /northridge-park.*city/],
      [(d) => delete d.courts[0].slots.tue, /northridge-park.*slots\.tue/],
      [(d) => (d.courts[0].name = ''), /northridge-park.*name/],
      [(d) => (d.courts[1].id = 'northridge-park'), /duplicate court id/],
      [(d) => d.courts.pop(), /expected 6 courts/],
      [(d) => (d.courts = 'none'), /courts must be an array/],
    ]
    for (const [mutate, message] of cases) {
      const data = copy()
      mutate(data)
      expect(() => validateCourtsData(data), String(message)).toThrow(message)
    }
  })

  test('a malformed file throws when lib/courts.ts loads', async () => {
    const data = copy()
    data.courts[2].slots.thu = ['20:00', '23:00']
    vi.resetModules()
    vi.doMock('@/data/courts.json', () => ({ default: data }))
    await expect(import('@/lib/courts')).rejects.toThrow(/ocean-park.*slots\.thu.*23:00/)
  })
})

describe('courtsApi at RALLY_NOW', () => {
  test('six entries in file order with exactly the documented keys', () => {
    const entries = courtsApi(parseFilters({}), RALLY_NOW)
    expect(entries).toHaveLength(6)
    for (const entry of entries) {
      expect(Object.keys(entry).sort()).toEqual(
        ['city', 'closedReason', 'courts', 'id', 'lights', 'name', 'openNow', 'parking', 'slots', 'state', 'status', 'timezone'].sort(),
      )
      expect(Object.keys(entry.slots)).toEqual(['today', 'tomorrow', 'sat'])
    }
  })

  test('Northridge Park matches the documented example', () => {
    expect(courtsApi(parseFilters({}), RALLY_NOW)[0]).toEqual({
      id: 'northridge-park',
      name: 'Northridge Park',
      city: 'Highlands Ranch',
      state: 'CO',
      timezone: 'America/Denver',
      courts: 4,
      lights: true,
      parking: true,
      openNow: true,
      status: 'Open until 10 pm',
      closedReason: null,
      slots: { today: ['18:00', '20:30'], tomorrow: ['07:30', '17:00'], sat: ['09:00', '14:00'] },
    })
  })

  test('Church Square Park closed now; Redstone open with no slot today', () => {
    const byId = Object.fromEntries(courtsApi(parseFilters({}), RALLY_NOW).map((e) => [e.id, e]))
    expect(byId['church-square-park']).toMatchObject({ openNow: false, status: 'Closed now · opens 7 am', closedReason: null })
    expect(byId['church-square-park'].slots).toEqual({ today: [], tomorrow: ['08:00', '11:30'], sat: ['10:00'] })
    expect(byId['redstone-park']).toMatchObject({ openNow: true, status: 'Open until 7 pm' })
    expect(byId['redstone-park'].slots.today).toEqual([])
  })

  test('?state=CA: Ocean Park and Memorial Park, Memorial closed on the coming Saturday', () => {
    const entries = courtsApi(parseFilters({ state: 'CA' }), RALLY_NOW)
    expect(entries.map((e) => e.id)).toEqual(['ocean-park', 'memorial-park'])
    expect(entries[1].slots.sat).toEqual([])
    expect(entries[1].closedReason).toBeNull()
  })

  test('day does not change the response', () => {
    const base = courtsApi(parseFilters({}), RALLY_NOW)
    expect(courtsApi(parseFilters({ day: 'sat' }), RALLY_NOW)).toEqual(base)
    expect(courtsApi(parseFilters({ day: 'tomorrow' }), RALLY_NOW)).toEqual(base)
  })

  test('?time=eve keeps all six with slots at 17:00 or later', () => {
    const entries = courtsApi(parseFilters({ time: 'eve' }), RALLY_NOW)
    expect(entries).toHaveLength(6)
    for (const entry of entries) {
      for (const list of Object.values(entry.slots)) {
        for (const hhmm of list) expect(hhmm >= '17:00').toBe(true)
      }
    }
    expect(entries[0].slots).toEqual({ today: ['18:00', '20:30'], tomorrow: ['17:00'], sat: [] })
  })

  test("closedReason is today's closure reason", () => {
    const saturday = new Date('2026-11-21T10:00:00-08:00')
    const memorial = courtsApi(parseFilters({ state: 'CA' }), saturday)[1]
    expect(memorial).toMatchObject({ openNow: false, status: 'Closed Saturday for resurfacing', closedReason: 'resurfacing' })
    expect(memorial.slots.today).toEqual([])
    expect(memorial.slots.sat).toEqual([])
    expect(memorial.slots.tomorrow).toEqual(['11:00', '16:30'])
  })

  test("closing today does not blank tomorrow's or a future Saturday's slots", () => {
    const lateTuesday = new Date('2026-11-17T22:30:00-07:00')
    const northridge = courtsApi(parseFilters({}), lateTuesday)[0]
    expect(northridge).toMatchObject({ openNow: false, status: 'Closed now · opens 7 am' })
    expect(northridge.slots).toEqual({ today: [], tomorrow: ['07:30', '17:00'], sat: ['09:00', '14:00'] })
  })
})
