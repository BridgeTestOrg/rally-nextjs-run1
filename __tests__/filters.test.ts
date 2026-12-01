// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { courtsApi, queryCourts } from '@/lib/courts'
import { inTimeBucket, parseFilters } from '@/lib/filters'

const RALLY_NOW = new Date('2026-11-17T17:40:00-07:00')
const DEFAULTS = { state: 'all', day: 'today', time: 'any', lights: false, parking: false }

describe('parseFilters', () => {
  test('defaults with no parameters', () => {
    expect(parseFilters(new URLSearchParams())).toEqual(DEFAULTS)
    expect(parseFilters({})).toEqual(DEFAULTS)
  })

  test('reads every valid value', () => {
    expect(parseFilters(new URLSearchParams('state=NJ&day=sat&time=eve&lights=1&parking=1'))).toEqual({
      state: 'NJ',
      day: 'sat',
      time: 'eve',
      lights: true,
      parking: true,
    })
  })

  test('each invalid value falls back on its own', () => {
    expect(parseFilters({ state: 'TX', day: 'friday', time: 'night', lights: 'yes', parking: 'true' })).toEqual(DEFAULTS)
    expect(parseFilters({ state: 'co', day: 'tomorrow' })).toEqual({ ...DEFAULTS, day: 'tomorrow' })
  })

  test('lights and parking are true only for exactly "1"', () => {
    for (const value of ['0', 'true', 'on', '', ' 1', '11']) {
      expect(parseFilters({ lights: value, parking: value })).toMatchObject({ lights: false, parking: false })
    }
    expect(parseFilters({ lights: '1' })).toMatchObject({ lights: true, parking: false })
  })

  test('array values use the first element', () => {
    expect(parseFilters({ state: ['CA', 'NJ'], time: ['bogus', 'am'], lights: ['1', '0'] })).toEqual({
      ...DEFAULTS,
      state: 'CA',
      lights: true,
    })
    expect(parseFilters(new URLSearchParams('state=CA&state=NJ'))).toMatchObject({ state: 'CA' })
  })

  test('undefined entries use defaults', () => {
    expect(parseFilters({ state: undefined, day: undefined })).toEqual(DEFAULTS)
  })
})

describe('inTimeBucket', () => {
  test('bucket edges 11:59 / 12:00 / 16:59 / 17:00', () => {
    expect(inTimeBucket('11:59', 'am')).toBe(true)
    expect(inTimeBucket('12:00', 'am')).toBe(false)
    expect(inTimeBucket('12:00', 'pm')).toBe(true)
    expect(inTimeBucket('16:59', 'pm')).toBe(true)
    expect(inTimeBucket('17:00', 'pm')).toBe(false)
    expect(inTimeBucket('16:59', 'eve')).toBe(false)
    expect(inTimeBucket('17:00', 'eve')).toBe(true)
    expect(inTimeBucket('11:59', 'pm')).toBe(false)
  })

  test('any accepts everything', () => {
    for (const hhmm of ['00:00', '07:00', '12:00', '17:00', '23:59']) expect(inTimeBucket(hhmm, 'any')).toBe(true)
  })
})

describe('queryCourts', () => {
  const ids = (q: ReturnType<typeof queryCourts>) => q.rows.map((r) => r.id)

  test('default view at RALLY_NOW: keeps the closed row, drops zero-slot courts, preserves order', () => {
    const q = queryCourts(parseFilters({}), RALLY_NOW)
    expect(ids(q)).toEqual(['northridge-park', 'ocean-park', 'memorial-park', 'pier-a-park', 'church-square-park'])
    const church = q.rows.find((r) => r.id === 'church-square-park')
    expect(church).toMatchObject({ closed: true, slots: [], statusText: 'Closed now · opens 7 am', closedReason: null })
    expect(q.count).toBe(4)
  })

  test('rows carry the documented CourtRow fields', () => {
    const row = queryCourts(parseFilters({}), RALLY_NOW).rows[0]
    expect(row).toEqual({
      id: 'northridge-park',
      name: 'Northridge Park',
      city: 'Highlands Ranch',
      state: 'CO',
      timeZone: 'America/Denver',
      courts: 4,
      lights: true,
      parking: true,
      closed: false,
      statusText: 'Open until 10 pm',
      closedReason: null,
      slots: [
        { hhmm: '18:00', at: '2026-11-17T18:00:00-07:00' },
        { hhmm: '20:30', at: '2026-11-17T20:30:00-07:00' },
      ],
    })
  })

  test('?state=CO&day=tomorrow (F-7)', () => {
    const q = queryCourts(parseFilters({ state: 'CO', day: 'tomorrow' }), RALLY_NOW)
    expect(q.rows.map((r) => [r.id, r.statusText, r.slots.map((s) => s.hhmm)])).toEqual([
      ['northridge-park', 'Open 7 am to 10 pm', ['07:30', '17:00']],
      ['redstone-park', 'Open 7 am to 7 pm', ['08:00', '10:30', '15:00']],
    ])
    expect(q.count).toBe(2)
  })

  test('?day=sat (F-7): the Memorial Park closure stays as a closed row and is not counted', () => {
    const q = queryCourts(parseFilters({ day: 'sat' }), RALLY_NOW)
    expect(ids(q)).toEqual(['northridge-park', 'redstone-park', 'ocean-park', 'memorial-park', 'pier-a-park', 'church-square-park'])
    expect(q.rows.find((r) => r.id === 'memorial-park')).toMatchObject({
      closed: true,
      slots: [],
      statusText: 'Closed Saturday for resurfacing',
      closedReason: 'resurfacing',
    })
    expect(q.count).toBe(5)
  })

  test('time, lights and parking filters', () => {
    expect(ids(queryCourts(parseFilters({ time: 'am', day: 'tomorrow' }), RALLY_NOW))).toEqual([
      'northridge-park',
      'redstone-park',
      'ocean-park',
      'memorial-park',
      'pier-a-park',
      'church-square-park',
    ])
    // Wednesday mornings in pm bucket: Ocean Park (09:00, 18:00) has none.
    expect(ids(queryCourts(parseFilters({ time: 'pm', day: 'tomorrow' }), RALLY_NOW))).toEqual([
      'redstone-park',
      'memorial-park',
    ])
    const lit = queryCourts(parseFilters({ lights: '1', parking: '1', day: 'tomorrow' }), RALLY_NOW)
    expect(ids(lit)).toEqual(['northridge-park', 'memorial-park'])
  })

  test('nothing matches: empty rows and zero count', () => {
    expect(queryCourts(parseFilters({ state: 'NJ', parking: '1' }), RALLY_NOW)).toEqual({ rows: [], count: 0 })
  })
})

describe('courtsApi', () => {
  test('lists every court matching state, lights and parking, even with no slots', () => {
    expect(courtsApi(parseFilters({}), RALLY_NOW).map((c) => c.id)).toEqual([
      'northridge-park',
      'redstone-park',
      'ocean-park',
      'memorial-park',
      'pier-a-park',
      'church-square-park',
    ])
    expect(courtsApi(parseFilters({ lights: '1' }), RALLY_NOW).map((c) => c.id)).toEqual([
      'northridge-park',
      'ocean-park',
      'memorial-park',
      'pier-a-park',
    ])
    expect(courtsApi(parseFilters({ state: 'NJ', parking: '1' }), RALLY_NOW)).toEqual([])
  })

  test('a time filter narrows each slots list but never drops a court', () => {
    const entries = courtsApi(parseFilters({ time: 'am' }), RALLY_NOW)
    expect(entries).toHaveLength(6)
    expect(entries.find((e) => e.id === 'northridge-park')?.slots).toEqual({ today: [], tomorrow: ['07:30'], sat: ['09:00'] })
  })
})
