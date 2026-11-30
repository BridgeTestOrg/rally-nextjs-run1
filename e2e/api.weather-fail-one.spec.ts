import { test, expect } from './fixtures'
import { NEXT_OPEN, delta, readHits } from './api-helpers'

// weather-fail-one (comp 06): Hoboken /points returns HTTP 500; CO and CA are ok.
test.describe.configure({ mode: 'serial' })

test('Hoboken is unavailable on every request and retried each time; CO and CA are reused', async ({ request }, testInfo) => {
  const before = await readHits(request, testInfo)

  const first = await request.get('/api/conditions')
  expect(first.status()).toBe(200)
  const afterFirst = await readHits(request, testInfo)
  const second = await request.get('/api/conditions')
  expect(second.status()).toBe(200)
  const afterSecond = await readHits(request, testInfo)

  for (const res of [first, second]) {
    const body = await res.json()
    expect(body.map((e: { state: string; available: boolean }) => [e.state, e.available])).toEqual([
      ['CO', true],
      ['CA', true],
      ['NJ', false],
    ])
    expect(body[0]).toMatchObject({ tempF: 41, windMph: 14, rainPct: 10, verdict: 'breezy' })
    expect(body[1]).toMatchObject({ tempF: 66, windMph: 8, rainPct: 0, verdict: 'playable' })
    expect(body[2]).toEqual({
      city: 'Hoboken',
      state: 'NJ',
      available: false,
      nextOpen: NEXT_OPEN[2],
      tempF: null,
      windMph: null,
      rainPct: null,
      verdict: null,
      updatedAt: null,
    })
  }

  // A failure is never cached: Hoboken /points is hit once per request.
  expect(delta(before, afterFirst, 'points').NJ).toBe(1)
  expect(delta(afterFirst, afterSecond, 'points').NJ).toBe(1)
  // A success is reused: CO and CA do not grow on the second request.
  expect(delta(afterFirst, afterSecond, 'points')).toMatchObject({ CO: 0, CA: 0 })
  expect(delta(afterFirst, afterSecond, 'hourly')).toMatchObject({ CO: 0, CA: 0 })
})
