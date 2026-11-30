// @vitest-environment node
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import {
  DEFAULT_PORT,
  PERIOD_COUNT,
  SCENARIOS,
  SLOW_HOURLY_MS,
  TIMEOUT_DELAY_MS,
  hourlyPeriods,
  nearestCity,
  resolvePort,
  resolveScenario,
  startStub,
} from '../e2e/weather-stub.mjs'

type Started = { server: Server; url: string }

const COORDS = {
  CO: '39.5480,-104.9690',
  CA: '34.0063,-118.4823',
  NJ: '40.7370,-74.0283',
} as const

const started: Server[] = []

async function stub(scenario = 'ok', delays = {}): Promise<Started> {
  // Port 0: the OS picks a free local port, so this never collides with a running stub.
  const s = (await startStub(0, '127.0.0.1', scenario, delays)) as Started
  started.push(s.server)
  return s
}

async function hits(url: string) {
  return (await fetch(`${url}/__hits`)).json()
}

let url: string

beforeAll(async () => {
  url = (await stub()).url
})

afterAll(async () => {
  await Promise.all(started.map((server) => new Promise((resolve) => server.close(resolve))))
})

describe('weather stub', () => {
  test('GET /healthz is 200', async () => {
    const res = await fetch(`${url}/healthz`)
    expect(res.status).toBe(200)
  })

  test('GET /points/{lat},{lon} links to the nearest city hourly forecast', async () => {
    const res = await fetch(`${url}/points/39.5481,-104.9739`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      properties: { forecastHourly: `${url}/gridpoints/CO/hourly` },
    })
    const ca = await (await fetch(`${url}/points/${COORDS.CA}`)).json()
    expect(ca.properties.forecastHourly).toBe(`${url}/gridpoints/CA/hourly`)
    const nj = await (await fetch(`${url}/points/40.7425,-74.0306`)).json()
    expect(nj.properties.forecastHourly).toBe(`${url}/gridpoints/NJ/hourly`)
  })

  test('the forecastHourly URL returns 192 NWS-shaped hourly periods covering 16-23 Nov 2026 local', async () => {
    for (const [city, timeZone, offset] of [
      ['CO', 'America/Denver', '-07:00'],
      ['CA', 'America/Los_Angeles', '-08:00'],
      ['NJ', 'America/New_York', '-05:00'],
    ] as const) {
      const points = await (await fetch(`${url}/points/${COORDS[city]}`)).json()
      const res = await fetch(points.properties.forecastHourly)
      expect(res.status).toBe(200)
      const { properties } = await res.json()
      const periods = properties.periods as Array<Record<string, unknown>>
      expect(periods).toHaveLength(PERIOD_COUNT)
      expect(periods[0].startTime).toBe(`2026-11-16T00:00:00${offset}`)
      expect(periods.at(-1)?.endTime).toBe(`2026-11-24T00:00:00${offset}`)

      for (const period of periods) {
        expect(period.startTime).toMatch(new RegExp(`${offset}$`))
        expect(typeof period.temperature).toBe('number')
        expect(period.temperatureUnit).toBe('F')
        expect(period.windSpeed).toMatch(/^\d+ mph$/)
        expect(period.probabilityOfPrecipitation).toEqual(expect.objectContaining({ value: expect.any(Number) }))
        expect(Date.parse(period.endTime as string) - Date.parse(period.startTime as string)).toBe(3_600_000)
      }

      const dates = new Set(
        periods.map((p) =>
          new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
            new Date(p.startTime as string),
          ),
        ),
      )
      for (let day = 16; day <= 23; day += 1) {
        expect(dates.has(`2026-11-${day}`), `${timeZone} 2026-11-${day}`).toBe(true)
      }
    }
  })

  test('ok scenario reproduces the comp 04 values', () => {
    const first = (city: 'CO' | 'CA' | 'NJ') => hourlyPeriods(city)[0]
    expect(first('CO')).toMatchObject({ temperature: 41, windSpeed: '14 mph', probabilityOfPrecipitation: { value: 10 } })
    expect(first('CA')).toMatchObject({ temperature: 66, windSpeed: '8 mph', probabilityOfPrecipitation: { value: 0 } })
    expect(first('NJ')).toMatchObject({ temperature: 47, windSpeed: '9 mph', probabilityOfPrecipitation: { value: 70 } })
  })

  test('unknown routes return a JSON 404', async () => {
    for (const path of ['/', '/points/abc', '/forecast/1,2/daily', '/gridpoints/TX/hourly']) {
      const res = await fetch(`${url}${path}`)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual(expect.objectContaining({ error: 'not found' }))
    }
  })
})

describe('nearestCity', () => {
  test('maps every known court to its city', () => {
    expect(nearestCity(39.548, -104.969)).toBe('CO')
    expect(nearestCity(39.5297, -104.9386)).toBe('CO')
    expect(nearestCity(34.0223, -118.4711)).toBe('CA')
    expect(nearestCity(40.7425, -74.0306)).toBe('NJ')
  })
})

describe('/__hits', () => {
  test('counts /points and hourly per city and records the last User-Agent; reading it changes nothing', async () => {
    const s = await stub()
    expect(await hits(s.url)).toEqual({
      points: { CO: 0, CA: 0, NJ: 0 },
      hourly: { CO: 0, CA: 0, NJ: 0 },
      userAgent: { CO: null, CA: null, NJ: null },
    })
    const points = await (await fetch(`${s.url}/points/${COORDS.CA}`, { headers: { 'User-Agent': 'probe-agent' } })).json()
    await fetch(points.properties.forecastHourly, { headers: { 'User-Agent': 'probe-agent' } })
    const after = await hits(s.url)
    expect(after).toEqual({
      points: { CO: 0, CA: 1, NJ: 0 },
      hourly: { CO: 0, CA: 1, NJ: 0 },
      userAgent: { CO: null, CA: 'probe-agent', NJ: null },
    })
    expect(await hits(s.url)).toEqual(after)
  })
})

describe('scenarios', () => {
  test('weather-fail-one fails only Hoboken /points with HTTP 500', async () => {
    const s = await stub('weather-fail-one')
    expect((await fetch(`${s.url}/points/${COORDS.NJ}`)).status).toBe(500)
    expect((await fetch(`${s.url}/points/${COORDS.CO}`)).status).toBe(200)
    expect((await fetch(`${s.url}/points/${COORDS.CA}`)).status).toBe(200)
    expect((await hits(s.url)).points).toEqual({ CO: 1, CA: 1, NJ: 1 })
  })

  test('weather-fail-all fails every /points with HTTP 500', async () => {
    const s = await stub('weather-fail-all')
    for (const coords of Object.values(COORDS)) {
      expect((await fetch(`${s.url}/points/${coords}`)).status).toBe(500)
    }
  })

  test('weather-slow answers /points at once and delays only the hourly response', async () => {
    const s = await stub('weather-slow', { slowMs: 300 })
    let t = performance.now()
    const points = await (await fetch(`${s.url}/points/${COORDS.CO}`)).json()
    expect(performance.now() - t).toBeLessThan(200)
    t = performance.now()
    const res = await fetch(points.properties.forecastHourly)
    expect(res.status).toBe(200)
    expect(performance.now() - t).toBeGreaterThanOrEqual(280)
    expect((await res.json()).properties.periods[0]).toMatchObject({ temperature: 41 })
  })

  test('weather-timeout delays every request, /points included', async () => {
    const s = await stub('weather-timeout', { timeoutMs: 300 })
    let t = performance.now()
    const points = await (await fetch(`${s.url}/points/${COORDS.NJ}`)).json()
    expect(performance.now() - t).toBeGreaterThanOrEqual(280)
    t = performance.now()
    await fetch(points.properties.forecastHourly)
    expect(performance.now() - t).toBeGreaterThanOrEqual(280)
  })

  test('the e2e delays are 2 s (slow hourly) and 4 s (timeout)', () => {
    expect(SLOW_HOURLY_MS).toBe(2_000)
    expect(TIMEOUT_DELAY_MS).toBe(4_000)
  })
})

describe('resolvePort', () => {
  test('prefers --port, then STUB_PORT, then PORT, then 4010', () => {
    expect(resolvePort(['--port', '4555'], { PORT: '4666', STUB_PORT: '4777' })).toBe(4555)
    expect(resolvePort(['--port=4777'], {})).toBe(4777)
    expect(resolvePort([], { PORT: '4666', STUB_PORT: '4888' })).toBe(4888)
    expect(resolvePort([], { PORT: '4666' })).toBe(4666)
    expect(resolvePort([], {})).toBe(DEFAULT_PORT)
    expect(DEFAULT_PORT).toBe(4010)
  })

  test('rejects an invalid port', () => {
    expect(() => resolvePort(['--port', 'abc'], {})).toThrow(/invalid port/)
  })
})

describe('resolveScenario', () => {
  test('prefers --scenario, then STUB_SCENARIO, then ok', () => {
    expect(resolveScenario(['--scenario', 'weather-slow'], { STUB_SCENARIO: 'weather-fail-all' })).toBe('weather-slow')
    expect(resolveScenario([], { STUB_SCENARIO: 'weather-fail-all' })).toBe('weather-fail-all')
    expect(resolveScenario([], {})).toBe('ok')
    expect(SCENARIOS).toEqual(['ok', 'weather-slow', 'weather-timeout', 'weather-fail-one', 'weather-fail-all'])
  })

  test('rejects an unknown scenario', () => {
    expect(() => resolveScenario([], { STUB_SCENARIO: 'chaos' })).toThrow(/unknown scenario/)
  })
})
