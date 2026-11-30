// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

// `cacheLife` only works inside the Next.js runtime; outside it the cached
// helper simply runs every time, which is what these unit tests need.
vi.mock('next/cache', () => ({ cacheLife: vi.fn() }))

import { cacheLife } from 'next/cache'
import {
  CACHE_LIFE,
  USER_AGENT,
  WeatherError,
  failureCategory,
  fetchForecast,
  getForecast,
  isFresh,
  loadForecast,
  normalizeHourly,
} from '@/lib/weather'

const BASE = 'http://127.0.0.1:4999'
const HOURLY = `${BASE}/gridpoints/CO/hourly`

function period(overrides: Record<string, unknown> = {}) {
  return {
    startTime: '2026-11-17T18:00:00-07:00',
    endTime: '2026-11-17T19:00:00-07:00',
    temperature: 41,
    temperatureUnit: 'F',
    windSpeed: '14 mph',
    probabilityOfPrecipitation: { unitCode: 'wmoUnit:percent', value: 10 },
    ...overrides,
  }
}

function hourlyBody(periods: unknown[] = [period()]) {
  return { properties: { periods } }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/geo+json' } })
}

type Call = { url: string; init: RequestInit }

/** A fake fetch answering /points then hourly; records every call. */
function fakeFetch(hourly: unknown = hourlyBody(), points: unknown = { properties: { forecastHourly: HOURLY } }) {
  const calls: Call[] = []
  const fn = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.includes('/points/')) return points instanceof Response ? points : json(points)
    return hourly instanceof Response ? hourly : json(hourly)
  })
  vi.stubGlobal('fetch', fn)
  return { fn, calls }
}

const envBackup = { ...process.env }

beforeEach(() => {
  delete process.env.WEATHER_URL
  delete process.env.RALLY_NOW
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  process.env = { ...envBackup }
})

describe('fetchForecast', () => {
  test('calls /points with 4-decimal coordinates, then forecastHourly, with the User-Agent and Accept on both', async () => {
    const { calls } = fakeFetch()
    const signal = new AbortController().signal
    await fetchForecast(39.548, -104.969, BASE, signal)
    expect(calls.map((c) => c.url)).toEqual([`${BASE}/points/39.5480,-104.9690`, HOURLY])
    for (const call of calls) {
      const headers = new Headers(call.init.headers)
      expect(headers.get('User-Agent')).toBe('Rally test app (hello@example.com)')
      expect(headers.get('Accept')).toBe('application/geo+json')
      expect(call.init.signal).toBe(signal)
      expect(call.init.redirect).toBe('error')
    }
    expect(USER_AGENT).toBe('Rally test app (hello@example.com)')
  })

  test('normalizes periods', async () => {
    fakeFetch()
    expect(await fetchForecast(39.548, -104.969, BASE, new AbortController().signal)).toEqual([
      { start: '2026-11-17T18:00:00-07:00', end: '2026-11-17T19:00:00-07:00', tempF: 41, windMph: 14, rainPct: 10 },
    ])
  })

  test('a trailing slash on WEATHER_URL is tolerated', async () => {
    const { calls } = fakeFetch()
    await fetchForecast(40.737, -74.0283, `${BASE}/`, new AbortController().signal)
    expect(calls[0].url).toBe(`${BASE}/points/40.7370,-74.0283`)
  })

  test('a non-2xx /points or hourly response is an http failure', async () => {
    fakeFetch(hourlyBody(), json({ error: 'x' }, 500))
    await expect(fetchForecast(1, 2, BASE, new AbortController().signal)).rejects.toMatchObject({ category: 'http' })
    fakeFetch(json({ error: 'x' }, 503))
    await expect(fetchForecast(1, 2, BASE, new AbortController().signal)).rejects.toMatchObject({ category: 'http' })
  })

  test('a forecastHourly on another origin, or with credentials, is refused before it is fetched', async () => {
    for (const forecastHourly of ['https://evil.example/gridpoints/CO/hourly', 'http://user:pw@127.0.0.1:4999/x', 'not a url']) {
      const { calls } = fakeFetch(hourlyBody(), { properties: { forecastHourly } })
      await expect(fetchForecast(1, 2, BASE, new AbortController().signal)).rejects.toMatchObject({ category: 'payload' })
      expect(calls).toHaveLength(1)
    }
  })

  test('a missing forecastHourly is a payload failure', async () => {
    fakeFetch(hourlyBody(), { properties: {} })
    await expect(fetchForecast(1, 2, BASE, new AbortController().signal)).rejects.toMatchObject({ category: 'payload' })
  })

  test('an invalid WEATHER_URL is a config failure and nothing is fetched', async () => {
    for (const bad of ['not a url', 'ftp://127.0.0.1', 'http://user:secret@127.0.0.1:4999']) {
      const { calls } = fakeFetch()
      const error = await fetchForecast(1, 2, bad, new AbortController().signal).catch((e) => e)
      expect(error).toMatchObject({ category: 'config' })
      expect(String(error.message)).not.toContain('secret')
      expect(calls).toHaveLength(0)
    }
  })

  test('a network error is a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))))
    await expect(fetchForecast(1, 2, BASE, new AbortController().signal)).rejects.toMatchObject({ category: 'network' })
  })

  test('a body that is not JSON is a payload failure', async () => {
    fakeFetch(new Response('<html>', { status: 200 }))
    await expect(fetchForecast(1, 2, BASE, new AbortController().signal)).rejects.toMatchObject({ category: 'payload' })
  })
})

describe('normalizeHourly', () => {
  test('"10 to 15 mph" gives 15', () => {
    expect(normalizeHourly(hourlyBody([period({ windSpeed: '10 to 15 mph' })]))[0].windMph).toBe(15)
  })

  test('a null probabilityOfPrecipitation.value gives 0', () => {
    expect(normalizeHourly(hourlyBody([period({ probabilityOfPrecipitation: { value: null } })]))[0].rainPct).toBe(0)
  })

  test('malformed bodies throw a payload failure', () => {
    const second = period({ startTime: '2026-11-17T19:00:00-07:00', endTime: '2026-11-17T20:00:00-07:00' })
    const bad: Array<[string, unknown]> = [
      ['no properties', {}],
      ['no periods', { properties: {} }],
      ['empty periods', hourlyBody([])],
      ['period not an object', hourlyBody([42])],
      ['Celsius', hourlyBody([period({ temperatureUnit: 'C' })])],
      ['temperature missing', hourlyBody([period({ temperature: undefined })])],
      ['temperature a string', hourlyBody([period({ temperature: '41' })])],
      ['wind with no number', hourlyBody([period({ windSpeed: 'calm' })])],
      ['wind missing', hourlyBody([period({ windSpeed: undefined })])],
      ['precipitation object missing', hourlyBody([period({ probabilityOfPrecipitation: undefined })])],
      ['precipitation value missing', hourlyBody([period({ probabilityOfPrecipitation: {} })])],
      ['precipitation value a string', hourlyBody([period({ probabilityOfPrecipitation: { value: '10' } })])],
      ['precipitation over 100', hourlyBody([period({ probabilityOfPrecipitation: { value: 140 } })])],
      ['start without offset', hourlyBody([period({ startTime: '2026-11-17T18:00:00' })])],
      ['end unparseable', hourlyBody([period({ endTime: 'later' })])],
      ['start not before end', hourlyBody([period({ endTime: '2026-11-17T18:00:00-07:00' })])],
      ['out of order', hourlyBody([second, period()])],
    ]
    for (const [label, body] of bad) {
      let error: unknown
      try {
        normalizeHourly(body)
      } catch (caught) {
        error = caught
      }
      expect(error, label).toBeInstanceOf(WeatherError)
      expect((error as WeatherError).category, label).toBe('payload')
    }
  })
})

describe('loadForecast', () => {
  test('one 3 s signal covers both calls, and the result is stamped with now()', async () => {
    process.env.RALLY_NOW = '2026-11-17T17:40:00-07:00'
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const { calls } = fakeFetch()
    const forecast = await loadForecast(39.548, -104.969, BASE)
    expect(timeout).toHaveBeenCalledTimes(1)
    expect(timeout).toHaveBeenCalledWith(3000)
    expect(calls).toHaveLength(2)
    expect(calls[0].init.signal).toBe(calls[1].init.signal)
    expect(forecast.fetchedAt).toBe('2026-11-18T00:40:00.000Z')
  })

  test('aborts after 3 s with a timeout failure', async () => {
    vi.useFakeTimers()
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms)
      return controller.signal
    })
    // A fetch that never answers on its own, but honours its signal.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
          }),
      ),
    )
    let settled: unknown = 'pending'
    const result = loadForecast(1, 2, BASE).then(
      () => (settled = 'resolved'),
      (error) => (settled = error),
    )
    await vi.advanceTimersByTimeAsync(2_999)
    expect(settled).toBe('pending')
    await vi.advanceTimersByTimeAsync(1)
    await result
    expect(settled).toBeInstanceOf(WeatherError)
    expect((settled as WeatherError).category).toBe('timeout')
  })

  test('a failure is never stamped', async () => {
    fakeFetch(hourlyBody([]))
    await expect(loadForecast(1, 2, BASE)).rejects.toMatchObject({ category: 'payload' })
  })
})

describe('isFresh', () => {
  const instant = new Date('2026-11-17T17:40:00-07:00')

  test('up to and including 10 minutes old is fresh', () => {
    expect(isFresh('2026-11-17T17:40:00-07:00', instant)).toBe(true)
    expect(isFresh('2026-11-17T17:30:00-07:00', instant)).toBe(true)
    expect(isFresh('2026-11-18T00:30:00.000Z', instant)).toBe(true)
  })

  test('more than 10 minutes old is not fresh', () => {
    expect(isFresh('2026-11-17T17:29:59-07:00', instant)).toBe(false)
    expect(isFresh('2026-11-18T00:29:59.999Z', instant)).toBe(false)
  })

  test('a stamp in the future, or an invalid stamp, is not fresh', () => {
    expect(isFresh('2026-11-17T17:40:01-07:00', instant)).toBe(false)
    expect(isFresh('not a date', instant)).toBe(false)
    expect(isFresh('', instant)).toBe(false)
  })
})

describe('getForecast', () => {
  const instant = new Date('2026-11-17T17:40:00-07:00')

  test('reads WEATHER_URL (default api.weather.gov) outside the cached scope and sets the cache life', async () => {
    process.env.RALLY_NOW = '2026-11-17T17:40:00-07:00'
    const { calls } = fakeFetch(hourlyBody(), { properties: { forecastHourly: 'https://api.weather.gov/gridpoints/BOU/1,2/forecast/hourly' } })
    await getForecast('CO', 39.548, -104.969, instant)
    expect(calls[0].url).toBe('https://api.weather.gov/points/39.5480,-104.9690')
    expect(cacheLife).toHaveBeenCalledWith(CACHE_LIFE)
    expect(CACHE_LIFE).toEqual({ stale: 60, revalidate: 300, expire: 600 })

    process.env.WEATHER_URL = BASE
    const second = fakeFetch()
    const forecast = await getForecast('CO', 39.548, -104.969, instant)
    expect(second.calls[0].url).toBe(`${BASE}/points/39.5480,-104.9690`)
    expect(forecast).toEqual({
      periods: [{ start: '2026-11-17T18:00:00-07:00', end: '2026-11-17T19:00:00-07:00', tempF: 41, windMph: 14, rainPct: 10 }],
      fetchedAt: '2026-11-18T00:40:00.000Z',
    })
  })

  test('a fresh fill stamped after the instant is used, not fetched a second time', async () => {
    process.env.WEATHER_URL = BASE
    process.env.RALLY_NOW = '2026-11-17T17:41:00-07:00' // the stamp is one minute after `instant`
    const { calls } = fakeFetch()
    const forecast = await getForecast('CO', 39.548, -104.969, instant)
    expect(forecast.fetchedAt).toBe('2026-11-18T00:41:00.000Z')
    expect(calls).toHaveLength(2)
  })

  test('failures carry their safe category and are not swallowed', async () => {
    process.env.WEATHER_URL = BASE
    process.env.RALLY_NOW = '2026-11-17T17:40:00-07:00'
    fakeFetch(hourlyBody(), json({ error: 'x' }, 500))
    const error = await getForecast('NJ', 40.737, -74.0283, instant).catch((e) => e)
    expect(error).toBeInstanceOf(WeatherError)
    expect(failureCategory(error)).toBe('http')
    expect(error.message).not.toContain(BASE)
  })
})

describe('failureCategory', () => {
  test('maps known errors and hides everything else as unexpected', () => {
    expect(failureCategory(new WeatherError('payload', 'x'))).toBe('payload')
    expect(failureCategory(new DOMException('t', 'TimeoutError'))).toBe('timeout')
    expect(failureCategory(new DOMException('a', 'AbortError'))).toBe('timeout')
    expect(failureCategory(new Error('boom'))).toBe('unexpected')
    expect(failureCategory('string')).toBe('unexpected')
  })
})
