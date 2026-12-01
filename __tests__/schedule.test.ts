// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { getCourts } from '@/lib/courts'
import {
  closureOn,
  hours,
  nextOpenForCity,
  openNow,
  slotsFor,
  status,
  targetDate,
  type Court,
} from '@/lib/schedule'

const RALLY_NOW = new Date('2026-11-17T17:40:00-07:00') // Tuesday

function court(overrides: Partial<Court> = {}): Court {
  return {
    id: 'test-court',
    name: 'Test Court',
    city: 'Highlands Ranch',
    state: 'CO',
    timezone: 'America/Denver',
    lat: 39.5,
    lon: -104.9,
    courts: 2,
    lights: true,
    parking: true,
    slots: {
      mon: ['08:00'],
      tue: ['07:00', '18:00', '21:00'],
      wed: ['09:00'],
      thu: ['10:00'],
      fri: ['11:00'],
      sat: ['12:00'],
      sun: ['13:00'],
    },
    closures: [],
    ...overrides,
  }
}

function byId(id: string): Court {
  const found = getCourts().find((c) => c.id === id)
  if (!found) throw new Error(id)
  return found
}

describe('hours', () => {
  test('07:00-22:00 with lights, 07:00-19:00 without', () => {
    expect(hours({ lights: true })).toEqual({ open: '07:00', close: '22:00' })
    expect(hours({ lights: false })).toEqual({ open: '07:00', close: '19:00' })
  })
})

describe('closureOn', () => {
  test('matches the closure by local date only', () => {
    const memorial = byId('memorial-park')
    expect(closureOn(memorial, '2026-11-21')).toEqual({ date: '2026-11-21', reason: 'resurfacing' })
    expect(closureOn(memorial, '2026-11-20')).toBeUndefined()
    expect(closureOn(memorial, '2026-11-22')).toBeUndefined()
  })
})

describe('targetDate', () => {
  test('today, tomorrow and the coming Saturday in the court zone', () => {
    const c = court()
    expect(targetDate('today', c, RALLY_NOW)).toBe('2026-11-17')
    expect(targetDate('tomorrow', c, RALLY_NOW)).toBe('2026-11-18')
    expect(targetDate('sat', c, RALLY_NOW)).toBe('2026-11-21')
  })

  test('the local date differs from UTC for a court in another zone', () => {
    // 2026-11-18T04:30Z is still Tuesday evening in Los Angeles.
    const la = court({ timezone: 'America/Los_Angeles' })
    expect(targetDate('today', la, new Date('2026-11-18T04:30:00Z'))).toBe('2026-11-17')
    expect(targetDate('today', court({ timezone: 'America/New_York' }), new Date('2026-11-18T05:30:00Z'))).toBe('2026-11-18')
  })

  test('Saturday is today when it is Saturday locally', () => {
    const saturdayMorning = new Date('2026-11-21T09:00:00-07:00')
    expect(targetDate('sat', court(), saturdayMorning)).toBe('2026-11-21')
    // Late Saturday in Denver is already Sunday in New York: next Saturday there.
    const lateSaturday = new Date('2026-11-21T23:30:00-07:00')
    expect(targetDate('sat', court(), lateSaturday)).toBe('2026-11-21')
    expect(targetDate('sat', court({ timezone: 'America/New_York' }), lateSaturday)).toBe('2026-11-28')
  })

  test('month rollover', () => {
    expect(targetDate('tomorrow', court(), new Date('2026-11-30T12:00:00-07:00'))).toBe('2026-12-01')
  })
})

describe('slotsFor', () => {
  test('today keeps only slots strictly after the instant, compared to the second', () => {
    const c = court()
    expect(slotsFor(c, 'today', new Date('2026-11-17T17:59:30-07:00')).map((s) => s.hhmm)).toEqual(['18:00', '21:00'])
    expect(slotsFor(c, 'today', new Date('2026-11-17T18:00:00-07:00')).map((s) => s.hhmm)).toEqual(['21:00'])
    expect(slotsFor(c, 'today', new Date('2026-11-17T18:00:01-07:00')).map((s) => s.hhmm)).toEqual(['21:00'])
  })

  test('slot instants carry the court offset', () => {
    expect(slotsFor(court(), 'today', RALLY_NOW)).toEqual([
      { hhmm: '18:00', at: '2026-11-17T18:00:00-07:00' },
      { hhmm: '21:00', at: '2026-11-17T21:00:00-07:00' },
    ])
  })

  test('future days list every slot of that weekday', () => {
    expect(slotsFor(court(), 'tomorrow', RALLY_NOW)).toEqual([{ hhmm: '09:00', at: '2026-11-18T09:00:00-07:00' }])
    expect(slotsFor(court(), 'sat', RALLY_NOW)).toEqual([{ hhmm: '12:00', at: '2026-11-21T12:00:00-07:00' }])
  })

  test('Saturday-as-today drops past slots', () => {
    const c = court({ slots: { ...court().slots, sat: ['09:00', '14:00'] } })
    expect(slotsFor(c, 'sat', new Date('2026-11-21T10:00:00-07:00')).map((s) => s.hhmm)).toEqual(['14:00'])
  })

  test('a closure date gives no slots', () => {
    expect(slotsFor(byId('memorial-park'), 'sat', RALLY_NOW)).toEqual([])
  })

  test('works in the court zone while the process is in UTC', () => {
    // 2026-11-18T01:30Z: 17:30 in LA (Tuesday), 20:30 in NY, 18:30 in Denver.
    const instant = new Date('2026-11-18T01:30:00Z')
    expect(slotsFor(byId('ocean-park'), 'today', instant).map((s) => s.hhmm)).toEqual(['19:30'])
    expect(slotsFor(byId('pier-a-park'), 'today', instant).map((s) => s.hhmm)).toEqual([])
    expect(slotsFor(byId('northridge-park'), 'today', instant).map((s) => s.hhmm)).toEqual(['20:30'])
  })
})

describe('openNow', () => {
  test('opening is inclusive, closing exclusive', () => {
    const c = court()
    expect(openNow(c, new Date('2026-11-17T06:59:59-07:00'))).toBe(false)
    expect(openNow(c, new Date('2026-11-17T07:00:00-07:00'))).toBe(true)
    expect(openNow(c, new Date('2026-11-17T21:59:59-07:00'))).toBe(true)
    expect(openNow(c, new Date('2026-11-17T22:00:00-07:00'))).toBe(false)
    const dark = court({ lights: false })
    expect(openNow(dark, new Date('2026-11-17T18:59:00-07:00'))).toBe(true)
    expect(openNow(dark, new Date('2026-11-17T19:00:00-07:00'))).toBe(false)
  })

  test('a closure today keeps the court closed', () => {
    const closed = court({ closures: [{ date: '2026-11-17', reason: 'repairs' }] })
    expect(openNow(closed, new Date('2026-11-17T12:00:00-07:00'))).toBe(false)
  })
})

describe('status', () => {
  test('closure on the target date', () => {
    expect(status(byId('memorial-park'), 'sat', RALLY_NOW)).toEqual({
      closed: true,
      statusText: 'Closed Saturday for resurfacing',
      closedReason: 'resurfacing',
    })
  })

  test('today after closing: closed now', () => {
    expect(status(court(), 'today', new Date('2026-11-17T22:00:00-07:00'))).toEqual({
      closed: true,
      statusText: 'Closed now · opens 7 am',
      closedReason: null,
    })
  })

  test('today before opening: closed-now copy, not closed', () => {
    expect(status(court(), 'today', new Date('2026-11-17T06:30:00-07:00'))).toEqual({
      closed: false,
      statusText: 'Closed now · opens 7 am',
      closedReason: null,
    })
  })

  test('today while open: open until closing', () => {
    expect(status(court(), 'today', RALLY_NOW).statusText).toBe('Open until 10 pm')
    expect(status(court({ lights: false }), 'today', RALLY_NOW).statusText).toBe('Open until 7 pm')
  })

  test('another day: regular hours copy', () => {
    expect(status(court(), 'tomorrow', RALLY_NOW)).toEqual({ closed: false, statusText: 'Open 7 am to 10 pm', closedReason: null })
    expect(status(court({ lights: false }), 'sat', RALLY_NOW).statusText).toBe('Open 7 am to 7 pm')
  })
})

describe('frozen comp clock (RALLY_NOW 2026-11-17T17:40:00-07:00)', () => {
  test('Church Square Park is closed now; every other court is open', () => {
    const open = Object.fromEntries(getCourts().map((c) => [c.id, openNow(c, RALLY_NOW)]))
    expect(open).toEqual({
      'northridge-park': true,
      'redstone-park': true,
      'ocean-park': true,
      'memorial-park': true,
      'pier-a-park': true,
      'church-square-park': false,
    })
    expect(status(byId('church-square-park'), 'today', RALLY_NOW).closed).toBe(true)
  })

  test('Redstone Park is open until 7 pm with no slot left today', () => {
    const redstone = byId('redstone-park')
    expect(status(redstone, 'today', RALLY_NOW).statusText).toBe('Open until 7 pm')
    expect(slotsFor(redstone, 'today', RALLY_NOW)).toEqual([])
  })

  test('the next open slot in each city matches the comps', () => {
    const city = (name: string) => getCourts().filter((c) => c.city === name)
    expect(nextOpenForCity(city('Highlands Ranch'), RALLY_NOW)).toEqual({
      courtId: 'northridge-park',
      courtName: 'Northridge Park',
      time: '2026-11-17T18:00:00-07:00',
    })
    expect(nextOpenForCity(city('Santa Monica'), RALLY_NOW)).toEqual({
      courtId: 'ocean-park',
      courtName: 'Ocean Park',
      time: '2026-11-17T17:00:00-08:00',
    })
    expect(nextOpenForCity(city('Hoboken'), RALLY_NOW)).toEqual({
      courtId: 'pier-a-park',
      courtName: 'Pier A Park',
      time: '2026-11-17T20:30:00-05:00',
    })
  })
})

describe('nextOpenForCity', () => {
  const empty = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }

  test('skips a closure day', () => {
    const c = court({ slots: { ...empty, wed: ['09:00'], thu: ['10:00'] }, closures: [{ date: '2026-11-18', reason: 'repairs' }] })
    expect(nextOpenForCity([c], RALLY_NOW)?.time).toBe('2026-11-19T10:00:00-07:00')
  })

  test('looks up to seven local days ahead, then gives null', () => {
    // Only Tuesday slots, all past today: next Tuesday (day 7) is within reach.
    const tuesdayOnly = court({ slots: { ...empty, tue: ['09:00'] } })
    expect(nextOpenForCity([tuesdayOnly], RALLY_NOW)?.time).toBe('2026-11-24T09:00:00-07:00')
    const closedNextTuesday = court({ slots: { ...empty, tue: ['09:00'] }, closures: [{ date: '2026-11-24', reason: 'repairs' }] })
    expect(nextOpenForCity([closedNextTuesday], RALLY_NOW)).toBeNull()
    expect(nextOpenForCity([court({ slots: empty })], RALLY_NOW)).toBeNull()
  })

  test('ties go to the first court in input order', () => {
    const a = court({ id: 'a', name: 'A' })
    const b = court({ id: 'b', name: 'B' })
    expect(nextOpenForCity([a, b], RALLY_NOW)?.courtId).toBe('a')
    expect(nextOpenForCity([b, a], RALLY_NOW)?.courtId).toBe('b')
  })

  test('picks the earliest instant across courts in different zones', () => {
    const denver = court({ id: 'denver', slots: { ...empty, tue: ['19:00'] } }) // 02:00Z
    const ny = court({ id: 'ny', timezone: 'America/New_York', slots: { ...empty, tue: ['20:30'] } }) // 01:30Z
    expect(nextOpenForCity([denver, ny], RALLY_NOW)).toEqual({ courtId: 'ny', courtName: 'Test Court', time: '2026-11-17T20:30:00-05:00' })
  })

  test('strictly after the instant', () => {
    const c = court({ slots: { ...empty, tue: ['17:40'], wed: ['08:00'] } })
    expect(nextOpenForCity([c], RALLY_NOW)?.time).toBe('2026-11-18T08:00:00-07:00')
  })
})
