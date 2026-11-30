import { afterEach, describe, expect, test } from 'vitest'
import { fill } from '@/lib/content'
import { date, hour, time, weekday } from '@/lib/format'

const DENVER = 'America/Denver'
const originalTZ = process.env.TZ

afterEach(() => {
  process.env.TZ = originalTZ
})

describe('time', () => {
  test('6:00 pm in Denver for 2026-11-18T01:00:00Z', () => {
    expect(time(new Date('2026-11-18T01:00:00Z'), DENVER)).toBe('6:00 pm')
  })

  test('midnight and noon are 12:00 am and 12:00 pm', () => {
    expect(time(new Date('2026-11-18T07:00:00Z'), DENVER)).toBe('12:00 am')
    expect(time(new Date('2026-11-18T19:00:00Z'), DENVER)).toBe('12:00 pm')
  })

  test('two-digit minutes and no leading zero on the hour', () => {
    expect(time(new Date('2026-11-18T14:05:00Z'), DENVER)).toBe('7:05 am')
  })

  test('joins with a plain ASCII space (no U+202F or U+00A0)', () => {
    const value = time(new Date('2026-11-18T01:00:00Z'), DENVER)
    expect(value).not.toMatch(/[  ]/)
    expect(value.split(' ')).toEqual(['6:00', 'pm'])
  })
})

describe('hour', () => {
  test('10 pm', () => {
    expect(hour(new Date('2026-11-18T05:00:00Z'), DENVER)).toBe('10 pm')
  })

  test('7 am, plain space', () => {
    const value = hour(new Date('2026-11-18T14:00:00Z'), DENVER)
    expect(value).toBe('7 am')
    expect(value).not.toMatch(/[  ]/)
  })
})

describe('date', () => {
  test('2 Nov: day first, short month, no leading zero', () => {
    expect(date(new Date('2026-11-02T18:00:00Z'), DENVER)).toBe('2 Nov')
  })

  test('uses the local date when the UTC date differs', () => {
    // 2026-11-03T02:00Z is still 2 Nov (7 pm) in Denver.
    expect(date(new Date('2026-11-03T02:00:00Z'), DENVER)).toBe('2 Nov')
    expect(date(new Date('2026-11-03T02:00:00Z'), 'UTC')).toBe('3 Nov')
  })
})

describe('weekday', () => {
  test('Saturday', () => {
    expect(weekday(new Date('2026-11-21T18:00:00Z'), DENVER)).toBe('Saturday')
  })

  test('local weekday across the UTC date boundary', () => {
    // Sunday 02:00 UTC is still Saturday evening in Denver.
    expect(weekday(new Date('2026-11-22T02:00:00Z'), DENVER)).toBe('Saturday')
  })
})

test('results do not depend on process.env.TZ', () => {
  const instant = new Date('2026-11-18T01:00:00Z')
  const results = ['UTC', 'America/New_York', 'Asia/Tokyo'].map((tz) => {
    process.env.TZ = tz
    return [time(instant, DENVER), hour(instant, DENVER), date(instant, DENVER), weekday(instant, DENVER)]
  })
  for (const result of results) expect(result).toEqual(['6:00 pm', '6 pm', '17 Nov', 'Tuesday'])
})

describe('fill', () => {
  test('replaces every placeholder, including repeats', () => {
    expect(fill('{a} and {b}, then {a}', { a: 'x', b: 'y' })).toBe('x and y, then x')
  })

  test('converts numbers, 0 and empty strings with String()', () => {
    expect(fill('{n} courts, {zero} open, [{empty}]', { n: 3, zero: 0, empty: '' })).toBe('3 courts, 0 open, []')
  })

  test('leaves placeholders with no matching key untouched', () => {
    expect(fill('Next open: {court}, {time}', { court: 'Pier A Park' })).toBe('Next open: Pier A Park, {time}')
  })

  test('only uses own keys, never inherited ones', () => {
    expect(fill('{toString} {constructor}', {})).toBe('{toString} {constructor}')
  })

  test('does not re-expand inserted text', () => {
    expect(fill('{a}', { a: '{b}', b: 'no' })).toBe('{b}')
  })
})
