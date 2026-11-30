// A dependency-free stand-in for the National Weather Service API, used by
// the e2e app servers through WEATHER_URL. Ticket 2 (Courts & weather) owns
// the comp-04 values and scenarios and extends this file.
//
//   GET /healthz                          -> 200 {"ok":true}
//   GET /points/{lat},{lon}               -> { properties: { forecastHourly } }
//   GET /forecast/{lat},{lon}/hourly      -> { properties: { periods: [...] } }
//   anything else                         -> 404 JSON
//
// Port: --port <n>, else PORT, else 4010.
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_PORT = 4010

// Hourly periods spanning every local calendar day from 2026-11-17 through
// 2026-11-25 in the courts' US time zones (UTC-10 .. UTC-4 all covered).
export const FORECAST_START = '2026-11-17T00:00:00Z'
export const FORECAST_END = '2026-11-26T12:00:00Z'

const HOUR_MS = 60 * 60 * 1000

/** Fixed placeholder NWS-shaped hourly periods. */
export function hourlyPeriods(start = FORECAST_START, end = FORECAST_END) {
  const periods = []
  const last = Date.parse(end)
  for (let t = Date.parse(start), number = 1; t < last; t += HOUR_MS, number += 1) {
    periods.push({
      number,
      name: '',
      startTime: new Date(t).toISOString(),
      endTime: new Date(t + HOUR_MS).toISOString(),
      isDaytime: true,
      temperature: 60,
      temperatureUnit: 'F',
      windSpeed: '5 mph',
      windDirection: 'N',
      probabilityOfPrecipitation: { unitCode: 'wmoUnit:percent', value: 10 },
      shortForecast: 'Sunny',
    })
  }
  return periods
}

/**
 * Resolve the port from argv (--port n / --port=n), then PORT, then 4010.
 * @param {string[]} [argv]
 * @param {Record<string, string | undefined>} [env]
 */
export function resolvePort(argv = process.argv.slice(2), env = process.env) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = arg === '--port' ? argv[i + 1] : arg.startsWith('--port=') ? arg.slice(7) : undefined
    if (value !== undefined) return toPort(value)
  }
  if (env.PORT !== undefined && env.PORT !== '') return toPort(env.PORT)
  return DEFAULT_PORT
}

/** @param {string} value */
function toPort(value) {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`weather-stub: invalid port ${JSON.stringify(value)}`)
  }
  return port
}

const COORD = '(-?\\d+(?:\\.\\d+)?),(-?\\d+(?:\\.\\d+)?)'
const POINTS = new RegExp(`^/points/${COORD}$`)
const HOURLY = new RegExp(`^/forecast/${COORD}/hourly$`)

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/geo+json' })
  res.end(JSON.stringify(body))
}

/** Create (but do not start) the stub server. `origin()` gives the base URL for links. */
export function createStubServer(origin) {
  return http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://stub.invalid').pathname
    if (req.method !== 'GET') return send(res, 404, { error: 'not found' })
    if (pathname === '/healthz') return send(res, 200, { ok: true })

    const point = POINTS.exec(pathname)
    if (point) {
      const [, lat, lon] = point
      return send(res, 200, {
        properties: { forecastHourly: `${origin()}/forecast/${lat},${lon}/hourly` },
      })
    }

    if (HOURLY.test(pathname)) {
      return send(res, 200, { properties: { periods: hourlyPeriods() } })
    }

    return send(res, 404, { error: 'not found', path: pathname })
  })
}

/** Start the stub on `port` (0 picks a free port). Resolves to { server, port, url }. */
export function startStub(port = DEFAULT_PORT, host = '127.0.0.1') {
  let url = ''
  const server = createStubServer(() => url)
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      const actual = server.address().port
      url = `http://${host}:${actual}`
      resolve({ server, port: actual, url })
    })
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await startStub(resolvePort())
  console.log(`weather-stub listening on ${url}`)
}
