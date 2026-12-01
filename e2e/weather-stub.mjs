// A dependency-free stand-in for the National Weather Service API, used by
// the e2e app servers through WEATHER_URL. One process per scenario: the
// scenario is fixed at start-up and there is no control or reset endpoint.
//
//   GET /healthz                          -> 200 {"ok":true}
//   GET /points/{lat},{lon}               -> { properties: { forecastHourly } }
//                                            (the nearest launch city's grid)
//   GET /gridpoints/{CITY}/hourly         -> { properties: { periods: [...] } }
//   GET /__hits                           -> read-only request counts and the
//                                            last User-Agent seen, per city
//   anything else                         -> 404 JSON
//
// Port: --port <n>, else STUB_PORT, else PORT, else 4010.
// Scenario: --scenario <name>, else STUB_SCENARIO, else "ok". One of:
//   ok               comp 04 values for every city
//   weather-slow     /points immediate; each hourly response delayed 2 s
//   weather-timeout  every request, /points included, delayed 4 s
//   weather-fail-one Hoboken (NJ) /points returns HTTP 500
//   weather-fail-all every /points returns HTTP 500
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_PORT = 4010
export const SCENARIOS = ['ok', 'weather-slow', 'weather-timeout', 'weather-fail-one', 'weather-fail-all']
export const CITY_KEYS = ['CO', 'CA', 'NJ']

/** Known court coordinates per city (from data/courts.json). */
export const CITY_POINTS = {
  CO: [
    [39.548, -104.969],
    [39.5297, -104.9386],
  ],
  CA: [
    [34.0063, -118.4823],
    [34.0223, -118.4711],
  ],
  NJ: [
    [40.737, -74.0283],
    [40.7425, -74.0306],
  ],
}

/** Each city's standard offset (DST ended on 1 Nov 2026). */
export const CITY_OFFSETS = { CO: '-07:00', CA: '-08:00', NJ: '-05:00' }

/** Comp 04 values per city. */
export const CITY_VALUES = {
  CO: { temperature: 41, windSpeed: '14 mph', rain: 10 },
  CA: { temperature: 66, windSpeed: '8 mph', rain: 0 },
  NJ: { temperature: 47, windSpeed: '9 mph', rain: 70 },
}

export const PERIOD_COUNT = 192
export const SLOW_HOURLY_MS = 2_000
export const TIMEOUT_DELAY_MS = 4_000

const HOUR_MS = 60 * 60 * 1000

function pad(n) {
  return String(n).padStart(2, '0')
}

/** ISO local time with `offset` for the instant `ms`. */
function localIso(ms, offset) {
  const sign = offset.startsWith('-') ? -1 : 1
  const [oh, om] = offset.slice(1).split(':').map(Number)
  const shifted = new Date(ms + sign * (oh * 60 + om) * 60_000)
  return (
    `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}` +
    `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}${offset}`
  )
}

/**
 * 192 one-hour NWS-shaped periods for a city, from 2026-11-16T00:00 local
 * through 2026-11-24T00:00 local, at the city's standard offset, with the
 * city's constant comp 04 values.
 * @param {'CO' | 'CA' | 'NJ'} city
 */
export function hourlyPeriods(city) {
  const offset = CITY_OFFSETS[city]
  const values = CITY_VALUES[city]
  const first = Date.parse(`2026-11-16T00:00:00${offset}`)
  const periods = []
  for (let i = 0; i < PERIOD_COUNT; i += 1) {
    const start = first + i * HOUR_MS
    periods.push({
      number: i + 1,
      name: '',
      startTime: localIso(start, offset),
      endTime: localIso(start + HOUR_MS, offset),
      isDaytime: true,
      temperature: values.temperature,
      temperatureUnit: 'F',
      windSpeed: values.windSpeed,
      windDirection: 'N',
      probabilityOfPrecipitation: { unitCode: 'wmoUnit:percent', value: values.rain },
      shortForecast: 'Sunny',
    })
  }
  return periods
}

/** The launch city whose known court is nearest to (lat, lon). */
export function nearestCity(lat, lon) {
  let best = 'CO'
  let bestDistance = Infinity
  for (const city of CITY_KEYS) {
    for (const [clat, clon] of CITY_POINTS[city]) {
      const distance = (clat - lat) ** 2 + (clon - lon) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = city
      }
    }
  }
  return best
}

function flag(argv, name) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === `--${name}`) return argv[i + 1]
    if (arg.startsWith(`--${name}=`)) return arg.slice(name.length + 3)
  }
  return undefined
}

/**
 * Resolve the port from argv (--port n / --port=n), then STUB_PORT, then
 * PORT, then 4010.
 * @param {string[]} [argv]
 * @param {Record<string, string | undefined>} [env]
 */
export function resolvePort(argv = process.argv.slice(2), env = process.env) {
  const fromArgs = flag(argv, 'port')
  if (fromArgs !== undefined) return toPort(fromArgs)
  if (env.STUB_PORT !== undefined && env.STUB_PORT !== '') return toPort(env.STUB_PORT)
  if (env.PORT !== undefined && env.PORT !== '') return toPort(env.PORT)
  return DEFAULT_PORT
}

/**
 * Resolve the scenario from argv (--scenario), then STUB_SCENARIO, then "ok".
 * @param {string[]} [argv]
 * @param {Record<string, string | undefined>} [env]
 */
export function resolveScenario(argv = process.argv.slice(2), env = process.env) {
  const value = flag(argv, 'scenario') ?? (env.STUB_SCENARIO || 'ok')
  if (!SCENARIOS.includes(value)) {
    throw new Error(`weather-stub: unknown scenario ${JSON.stringify(value)}`)
  }
  return value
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
const HOURLY = /^\/gridpoints\/(CO|CA|NJ)\/hourly$/

function send(res, status, body) {
  if (res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/geo+json' })
  res.end(JSON.stringify(body))
}

function emptyCounts() {
  return { CO: 0, CA: 0, NJ: 0 }
}

/**
 * Create (but do not start) the stub server for one scenario. `origin()`
 * gives the base URL for links. `delays` exists for the stub's own unit
 * tests; the e2e servers always use the defaults.
 */
export function createStubServer(
  origin,
  scenario = 'ok',
  { slowMs = SLOW_HOURLY_MS, timeoutMs = TIMEOUT_DELAY_MS } = {},
) {
  if (!SCENARIOS.includes(scenario)) throw new Error(`weather-stub: unknown scenario ${JSON.stringify(scenario)}`)
  const hits = { points: emptyCounts(), hourly: emptyCounts(), userAgent: { CO: null, CA: null, NJ: null } }
  const timers = new Set()

  const later = (ms, fn) => {
    const timer = setTimeout(() => {
      timers.delete(timer)
      fn()
    }, ms)
    timers.add(timer)
  }

  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://stub.invalid').pathname
    if (req.method !== 'GET') return send(res, 404, { error: 'not found' })
    if (pathname === '/healthz') return send(res, 200, { ok: true })
    if (pathname === '/__hits') return send(res, 200, hits)

    const point = POINTS.exec(pathname)
    if (point) {
      const city = nearestCity(Number(point[1]), Number(point[2]))
      hits.points[city] += 1
      hits.userAgent[city] = req.headers['user-agent'] ?? null
      const fails = scenario === 'weather-fail-all' || (scenario === 'weather-fail-one' && city === 'NJ')
      const respond = () =>
        fails
          ? send(res, 500, { error: 'stub failure', city })
          : send(res, 200, { properties: { forecastHourly: `${origin()}/gridpoints/${city}/hourly` } })
      return scenario === 'weather-timeout' ? later(timeoutMs, respond) : respond()
    }

    const hourly = HOURLY.exec(pathname)
    if (hourly) {
      const city = hourly[1]
      hits.hourly[city] += 1
      hits.userAgent[city] = req.headers['user-agent'] ?? null
      const respond = () => send(res, 200, { properties: { periods: hourlyPeriods(city) } })
      if (scenario === 'weather-timeout') return later(timeoutMs, respond)
      if (scenario === 'weather-slow') return later(slowMs, respond)
      return respond()
    }

    return send(res, 404, { error: 'not found', path: pathname })
  })
  server.on('close', () => {
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
  })
  return server
}

/**
 * Start the stub on `port` (0 picks a free port) for `scenario`. Resolves to
 * { server, port, url, scenario }.
 */
export function startStub(port = DEFAULT_PORT, host = '127.0.0.1', scenario = 'ok', delays = {}) {
  let url = ''
  const server = createStubServer(() => url, scenario, delays)
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      const actual = server.address().port
      url = `http://${host}:${actual}`
      resolve({ server, port: actual, url, scenario })
    })
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const scenario = resolveScenario()
  const { url } = await startStub(resolvePort(), '127.0.0.1', scenario)
  console.log(`weather-stub (${scenario}) listening on ${url}`)
}
