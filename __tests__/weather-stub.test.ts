// @vitest-environment node
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { DEFAULT_PORT, resolvePort, startStub } from '../e2e/weather-stub.mjs'

let server: Server
let url: string

beforeAll(async () => {
  // Port 0: the OS picks a free local port, so this never collides with a running stub.
  const started = await startStub(0)
  server = started.server
  url = started.url
})

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
})

describe('weather stub', () => {
  test('GET /healthz is 200', async () => {
    const res = await fetch(`${url}/healthz`)
    expect(res.status).toBe(200)
  })

  test('GET /points/{lat},{lon} links to its own hourly forecast', async () => {
    const res = await fetch(`${url}/points/39.5481,-104.9739`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      properties: { forecastHourly: `${url}/forecast/39.5481,-104.9739/hourly` },
    })
  })

  test('the forecastHourly URL returns NWS-shaped hourly periods covering 17-25 Nov 2026', async () => {
    const points = await (await fetch(`${url}/points/34.0195,-118.4912`)).json()
    const res = await fetch(points.properties.forecastHourly)
    expect(res.status).toBe(200)
    const { properties } = await res.json()
    const periods = properties.periods as Array<Record<string, unknown>>
    expect(periods.length).toBeGreaterThan(0)

    for (const period of periods) {
      expect(typeof period.startTime).toBe('string')
      expect(typeof period.endTime).toBe('string')
      expect(typeof period.temperature).toBe('number')
      expect(period.windSpeed).toMatch(/^\d+ mph$/)
      expect(period.probabilityOfPrecipitation).toEqual(expect.objectContaining({ value: expect.any(Number) }))
      expect(Date.parse(period.endTime as string) - Date.parse(period.startTime as string)).toBe(3_600_000)
    }

    // Every local date 17..25 Nov in Denver, Los Angeles and New York has hours.
    for (const timeZone of ['America/Denver', 'America/Los_Angeles', 'America/New_York']) {
      const dates = new Set(
        periods.map((p) =>
          new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
            new Date(p.startTime as string),
          ),
        ),
      )
      for (let day = 17; day <= 25; day += 1) {
        expect(dates.has(`2026-11-${day}`), `${timeZone} 2026-11-${day}`).toBe(true)
      }
    }
  })

  test('unknown routes return a JSON 404', async () => {
    for (const path of ['/', '/points/abc', '/forecast/1,2/daily']) {
      const res = await fetch(`${url}${path}`)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual(expect.objectContaining({ error: 'not found' }))
    }
  })
})

describe('resolvePort', () => {
  test('prefers --port, then PORT, then 4010', () => {
    expect(resolvePort(['--port', '4555'], { PORT: '4666' })).toBe(4555)
    expect(resolvePort(['--port=4777'], {})).toBe(4777)
    expect(resolvePort([], { PORT: '4666' })).toBe(4666)
    expect(resolvePort([], {})).toBe(DEFAULT_PORT)
    expect(DEFAULT_PORT).toBe(4010)
  })

  test('rejects an invalid port', () => {
    expect(() => resolvePort(['--port', 'abc'], {})).toThrow(/invalid port/)
  })
})
