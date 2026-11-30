import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { now } from '@/lib/clock'

const original = process.env.RALLY_NOW

beforeEach(() => {
  delete process.env.RALLY_NOW
})

afterEach(() => {
  if (original === undefined) delete process.env.RALLY_NOW
  else process.env.RALLY_NOW = original
})

function expectRallyNowError(value: string) {
  process.env.RALLY_NOW = value
  let error: unknown
  try {
    now()
  } catch (caught) {
    error = caught
  }
  expect(error).toBeInstanceOf(Error)
  const message = (error as Error).message
  expect(message).toContain('RALLY_NOW')
  if (value.trim() !== '') expect(message).not.toContain(value)
}

describe('now', () => {
  test('unset: real time, within 1s of Date.now()', () => {
    expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(1000)
  })

  test('honours an explicit offset', () => {
    process.env.RALLY_NOW = '2026-11-17T17:40:00-07:00'
    expect(now().toISOString()).toBe('2026-11-18T00:40:00.000Z')
  })

  test('honours Z, seconds and fractions', () => {
    process.env.RALLY_NOW = '2026-11-17T17:40:05.250Z'
    expect(now().toISOString()).toBe('2026-11-17T17:40:05.250Z')
  })

  test('reads the variable on every call', () => {
    process.env.RALLY_NOW = '2026-11-17T17:40:00-07:00'
    expect(now().toISOString()).toBe('2026-11-18T00:40:00.000Z')
    process.env.RALLY_NOW = '2026-01-01T00:00:00Z'
    expect(now().toISOString()).toBe('2026-01-01T00:00:00.000Z')
    delete process.env.RALLY_NOW
    expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(1000)
  })

  test('an empty value is an error, not the real clock', () => {
    expectRallyNowError('')
  })

  test('a value without an offset throws naming RALLY_NOW', () => {
    expectRallyNowError('2026-11-17T17:40:00')
    expectRallyNowError('2026-11-17')
  })

  test('garbage throws naming RALLY_NOW without echoing the value', () => {
    expectRallyNowError('not-a-date')
    expectRallyNowError('secret-token-123')
  })

  test('malformed offsets throw', () => {
    expectRallyNowError('2026-11-17T17:40:00-0700')
    expectRallyNowError('2026-11-17T17:40:00+7:00')
    expectRallyNowError('2026-11-17T17:40:00+24:00')
    expectRallyNowError('2026-11-17T17:40:00+05:60')
  })

  test('impossible dates and times throw instead of normalizing', () => {
    expectRallyNowError('2026-02-30T12:00:00Z')
    expectRallyNowError('2026-02-29T12:00:00Z') // 2026 is not a leap year
    expectRallyNowError('2026-13-01T12:00:00Z')
    expectRallyNowError('2026-11-31T12:00:00Z')
    expectRallyNowError('2026-11-17T24:00:00Z')
    expectRallyNowError('2026-11-17T17:60:00Z')
  })

  test('accepts a real leap day', () => {
    process.env.RALLY_NOW = '2028-02-29T12:00:00Z'
    expect(now().toISOString()).toBe('2028-02-29T12:00:00.000Z')
  })
})
