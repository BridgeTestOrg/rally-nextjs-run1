import { describe, expect, test } from 'vitest'
import { verdict } from '@/lib/verdict'

const calm = { tempF: 65, windMph: 5, rainPct: 0 }

describe('verdict', () => {
  test('temperature boundary at 39/40 °F', () => {
    expect(verdict({ ...calm, tempF: 39 })).toBe('not_today')
    expect(verdict({ ...calm, tempF: 40 })).toBe('playable')
  })

  test('wind boundaries at 11/12 and 17/18 mph', () => {
    expect(verdict({ ...calm, windMph: 11 })).toBe('playable')
    expect(verdict({ ...calm, windMph: 12 })).toBe('breezy')
    expect(verdict({ ...calm, windMph: 17 })).toBe('breezy')
    expect(verdict({ ...calm, windMph: 18 })).toBe('not_today')
  })

  test('rain boundaries at 29/30 and 59/60 %', () => {
    expect(verdict({ ...calm, rainPct: 29 })).toBe('playable')
    expect(verdict({ ...calm, rainPct: 30 })).toBe('breezy')
    expect(verdict({ ...calm, rainPct: 59 })).toBe('breezy')
    expect(verdict({ ...calm, rainPct: 60 })).toBe('not_today')
  })

  test('not_today wins over every other rule', () => {
    expect(verdict({ tempF: 30, windMph: 0, rainPct: 0 })).toBe('not_today')
    expect(verdict({ tempF: 70, windMph: 5, rainPct: 90 })).toBe('not_today')
  })

  test('the comp 04 values', () => {
    expect(verdict({ tempF: 41, windMph: 14, rainPct: 10 })).toBe('breezy')
    expect(verdict({ tempF: 66, windMph: 8, rainPct: 0 })).toBe('playable')
    expect(verdict({ tempF: 47, windMph: 9, rainPct: 70 })).toBe('not_today')
  })
})
