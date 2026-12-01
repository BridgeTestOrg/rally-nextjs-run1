import { test, expect } from './fixtures'
import { CITY_KEYS, NEXT_OPEN, delta, readHits } from './api-helpers'

// weather-fail-all (comp 07): every /points returns HTTP 500.
test.describe.configure({ mode: 'serial' })

test('every city is unavailable with its next slot kept, status 200, and retried on the next request', async ({ request }, testInfo) => {
  const before = await readHits(request, testInfo)
  const res = await request.get('/api/conditions')
  expect(res.status()).toBe(200)
  expect(res.headers()['cache-control']).toBe('no-store')
  const body = await res.json()
  expect(body).toEqual(
    ['Highlands Ranch', 'Santa Monica', 'Hoboken'].map((city, i) => ({
      city,
      state: CITY_KEYS[i],
      available: false,
      nextOpen: NEXT_OPEN[i],
      tempF: null,
      windMph: null,
      rainPct: null,
      verdict: null,
      updatedAt: null,
    })),
  )
  const afterFirst = await readHits(request, testInfo)
  expect(delta(before, afterFirst, 'points')).toEqual({ CO: 1, CA: 1, NJ: 1 })

  expect((await request.get('/api/conditions')).status()).toBe(200)
  const afterSecond = await readHits(request, testInfo)
  expect(delta(afterFirst, afterSecond, 'points')).toEqual({ CO: 1, CA: 1, NJ: 1 })
})
