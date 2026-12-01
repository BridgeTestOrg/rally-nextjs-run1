import { describe, expect, test } from 'vitest'
import { addLocalDays, isoWithOffset, localParts, weekdayOf, zonedInstant } from '@/lib/zoned'

const DENVER = 'America/Denver'
const LA = 'America/Los_Angeles'
const NY = 'America/New_York'

describe('process time zone', () => {
  test('unit tests run in UTC', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC')
  })
})

describe('localParts', () => {
  test('the same instant gives each court its own local date, weekday and minutes', () => {
    const instant = new Date('2026-11-18T04:30:15Z')
    expect(localParts(instant, DENVER)).toEqual({ date: '2026-11-17', weekday: 'tue', minutes: 21 * 60 + 30, seconds: 15 })
    expect(localParts(instant, LA)).toEqual({ date: '2026-11-17', weekday: 'tue', minutes: 20 * 60 + 30, seconds: 15 })
    expect(localParts(instant, NY)).toEqual({ date: '2026-11-17', weekday: 'tue', minutes: 23 * 60 + 30, seconds: 15 })
    expect(localParts(instant, 'UTC')).toEqual({ date: '2026-11-18', weekday: 'wed', minutes: 4 * 60 + 30, seconds: 15 })
  })

  test('local midnight is minute 0', () => {
    expect(localParts(new Date('2026-11-17T05:00:00Z'), NY)).toEqual({ date: '2026-11-17', weekday: 'tue', minutes: 0, seconds: 0 })
  })
})

describe('zonedInstant', () => {
  test('Denver offset is -06:00 on 2026-10-31 and -07:00 on 2026-11-01 (DST ends)', () => {
    expect(zonedInstant('2026-10-31', '12:00', DENVER).toISOString()).toBe('2026-10-31T18:00:00.000Z')
    expect(zonedInstant('2026-11-01', '12:00', DENVER).toISOString()).toBe('2026-11-01T19:00:00.000Z')
  })

  test('spring-forward gap 2026-03-08 02:30 Denver moves to the first valid instant (03:00 MDT)', () => {
    const instant = zonedInstant('2026-03-08', '02:30', DENVER)
    expect(instant.toISOString()).toBe('2026-03-08T09:00:00.000Z')
    expect(isoWithOffset(instant, DENVER)).toBe('2026-03-08T03:00:00-06:00')
  })

  test('times either side of the gap keep their own offsets', () => {
    expect(zonedInstant('2026-03-08', '01:59', DENVER).toISOString()).toBe('2026-03-08T08:59:00.000Z')
    expect(zonedInstant('2026-03-08', '03:00', DENVER).toISOString()).toBe('2026-03-08T09:00:00.000Z')
  })

  test('fall-back overlap 2026-11-01 01:30 Denver resolves to the earlier occurrence (MDT)', () => {
    expect(zonedInstant('2026-11-01', '01:30', DENVER).toISOString()).toBe('2026-11-01T07:30:00.000Z')
  })

  test('the comp slots resolve in each zone', () => {
    expect(zonedInstant('2026-11-17', '18:00', DENVER).toISOString()).toBe('2026-11-18T01:00:00.000Z')
    expect(zonedInstant('2026-11-17', '17:00', LA).toISOString()).toBe('2026-11-18T01:00:00.000Z')
    expect(zonedInstant('2026-11-17', '20:30', NY).toISOString()).toBe('2026-11-18T01:30:00.000Z')
  })

  test('rejects malformed input', () => {
    expect(() => zonedInstant('2026-02-30', '10:00', DENVER)).toThrow()
    expect(() => zonedInstant('2026-11-17', '24:00', DENVER)).toThrow()
  })
})

describe('isoWithOffset', () => {
  test('always has seconds and a numeric offset, never Z', () => {
    expect(isoWithOffset(new Date('2026-11-18T01:00:00Z'), DENVER)).toBe('2026-11-17T18:00:00-07:00')
    expect(isoWithOffset(new Date('2026-11-18T00:40:00Z'), LA)).toBe('2026-11-17T16:40:00-08:00')
    expect(isoWithOffset(new Date('2026-11-18T00:40:05Z'), NY)).toBe('2026-11-17T19:40:05-05:00')
    expect(isoWithOffset(new Date('2026-11-18T00:40:00Z'), 'UTC')).toBe('2026-11-18T00:40:00+00:00')
  })

  test('summer offsets', () => {
    expect(isoWithOffset(new Date('2026-07-01T18:00:00Z'), DENVER)).toBe('2026-07-01T12:00:00-06:00')
  })
})

describe('addLocalDays', () => {
  test('calendar arithmetic across month, year and leap day', () => {
    expect(addLocalDays('2026-11-17', 1)).toBe('2026-11-18')
    expect(addLocalDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addLocalDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addLocalDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addLocalDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addLocalDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addLocalDays('2026-11-17', 7)).toBe('2026-11-24')
  })

  test('the DST change day is still one calendar day', () => {
    expect(addLocalDays('2026-11-01', 1)).toBe('2026-11-02')
    expect(addLocalDays('2026-03-08', 1)).toBe('2026-03-09')
  })
})

describe('weekdayOf', () => {
  test('known dates', () => {
    expect(weekdayOf('2026-11-17')).toBe('tue')
    expect(weekdayOf('2026-11-21')).toBe('sat')
    expect(weekdayOf('2026-11-22')).toBe('sun')
  })
})
