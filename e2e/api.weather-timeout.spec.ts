import { test, expect } from './fixtures'
import { CITY_KEYS, NEXT_OPEN, delta, readHits } from './api-helpers'

// weather-timeout: every stub request waits 4 s, past the 3 s per-city budget.
test.describe.configure({ mode: 'serial' })

test('cities are cut off at 3 s in parallel, and a timeout is never cached', async ({ request }, testInfo) => {
  // Warm the server up so the timing below measures the weather budget only.
  expect((await request.get('/api/courts')).status()).toBe(200)

  const before = await readHits(request, testInfo)
  const started = Date.now()
  const res = await request.get('/api/conditions', { timeout: 15_000 })
  const elapsed = Date.now() - started
  expect(res.status()).toBe(200)
  // Three cities one after another would take at least 9 s.
  expect(elapsed).toBeLessThan(4_000)

  const body = await res.json()
  expect(body).toHaveLength(3)
  body.forEach((entry: Record<string, unknown>, i: number) => {
    expect(entry).toMatchObject({
      state: CITY_KEYS[i],
      available: false,
      nextOpen: NEXT_OPEN[i],
      tempF: null,
      windMph: null,
      rainPct: null,
      verdict: null,
      updatedAt: null,
    })
  })
  const afterFirst = await readHits(request, testInfo)
  expect(delta(before, afterFirst, 'points')).toEqual({ CO: 1, CA: 1, NJ: 1 })

  expect((await request.get('/api/conditions', { timeout: 15_000 })).status()).toBe(200)
  const afterSecond = await readHits(request, testInfo)
  expect(delta(afterFirst, afterSecond, 'points')).toEqual({ CO: 1, CA: 1, NJ: 1 })
})
