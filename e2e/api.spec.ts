import { test, expect } from './fixtures'
import { CITY_KEYS, CONDITIONS_KEYS, COURTS_KEYS, readHits } from './api-helpers'

// Default project: the `ok` stub (comp 04) and RALLY_NOW=2026-11-17T17:40:00-07:00.

test.describe('GET /api/courts', () => {
  test('six entries in file order with exactly the documented keys and no-store', async ({ request }) => {
    const res = await request.get('/api/courts')
    expect(res.status()).toBe(200)
    expect(res.headers()['cache-control']).toBe('no-store')
    const body = await res.json()
    expect(body.map((e: { id: string }) => e.id)).toEqual([
      'northridge-park',
      'redstone-park',
      'ocean-park',
      'memorial-park',
      'pier-a-park',
      'church-square-park',
    ])
    for (const entry of body) {
      expect(Object.keys(entry).sort()).toEqual([...COURTS_KEYS].sort())
      expect(Object.keys(entry.slots)).toEqual(['today', 'tomorrow', 'sat'])
    }
  })

  test('Church Square closed now, Northridge open until 10 pm, Redstone open with no slot today', async ({ request }) => {
    const body = await (await request.get('/api/courts')).json()
    const byId = Object.fromEntries(body.map((e: { id: string }) => [e.id, e]))
    expect(byId['northridge-park']).toEqual({
      id: 'northridge-park',
      name: 'Northridge Park',
      city: 'Highlands Ranch',
      state: 'CO',
      timezone: 'America/Denver',
      courts: 4,
      lights: true,
      parking: true,
      openNow: true,
      status: 'Open until 10 pm',
      closedReason: null,
      slots: { today: ['18:00', '20:30'], tomorrow: ['07:30', '17:00'], sat: ['09:00', '14:00'] },
    })
    expect(byId['church-square-park']).toMatchObject({ openNow: false, status: 'Closed now · opens 7 am', closedReason: null })
    expect(byId['church-square-park'].slots.today).toEqual([])
    expect(byId['redstone-park']).toMatchObject({ openNow: true })
    expect(byId['redstone-park'].slots.today).toEqual([])
    for (const id of ['northridge-park', 'redstone-park', 'ocean-park', 'memorial-park', 'pier-a-park']) {
      expect(byId[id].openNow, id).toBe(true)
    }
  })

  test('?state=CA: Ocean Park and Memorial Park; the Saturday closure empties Memorial sat', async ({ request }) => {
    const body = await (await request.get('/api/courts?state=CA')).json()
    expect(body.map((e: { id: string }) => e.id)).toEqual(['ocean-park', 'memorial-park'])
    expect(body[1].slots.sat).toEqual([])
  })

  test('?day=sat changes nothing: same courts and slots keys', async ({ request }) => {
    const base = await (await request.get('/api/courts')).json()
    const sat = await (await request.get('/api/courts?day=sat')).json()
    expect(sat).toEqual(base)
  })

  test('?time=eve keeps all six courts with slots at 17:00 or later', async ({ request }) => {
    const body = await (await request.get('/api/courts?time=eve')).json()
    expect(body).toHaveLength(6)
    for (const entry of body) {
      for (const list of Object.values(entry.slots) as string[][]) {
        for (const hhmm of list) expect(hhmm >= '17:00', `${entry.id} ${hhmm}`).toBe(true)
      }
    }
    expect(body[0].slots).toEqual({ today: ['18:00', '20:30'], tomorrow: ['17:00'], sat: [] })
  })
})

test.describe('GET /api/conditions', () => {
  test('ok scenario: comp 04 values for CO, CA, NJ with exactly the documented keys', async ({ request }) => {
    const res = await request.get('/api/conditions')
    expect(res.status()).toBe(200)
    expect(res.headers()['cache-control']).toBe('no-store')
    const body = await res.json()
    expect(body).toHaveLength(3)
    for (const entry of body) expect(Object.keys(entry).sort()).toEqual([...CONDITIONS_KEYS].sort())
    expect(body).toEqual([
      {
        city: 'Highlands Ranch',
        state: 'CO',
        available: true,
        nextOpen: { courtId: 'northridge-park', time: '2026-11-17T18:00:00-07:00' },
        tempF: 41,
        windMph: 14,
        rainPct: 10,
        verdict: 'breezy',
        updatedAt: '2026-11-17T17:40:00-07:00',
      },
      {
        city: 'Santa Monica',
        state: 'CA',
        available: true,
        nextOpen: { courtId: 'ocean-park', time: '2026-11-17T17:00:00-08:00' },
        tempF: 66,
        windMph: 8,
        rainPct: 0,
        verdict: 'playable',
        updatedAt: '2026-11-17T16:40:00-08:00',
      },
      {
        city: 'Hoboken',
        state: 'NJ',
        available: true,
        nextOpen: { courtId: 'pier-a-park', time: '2026-11-17T20:30:00-05:00' },
        tempF: 47,
        windMph: 9,
        rainPct: 70,
        verdict: 'not_today',
        updatedAt: '2026-11-17T19:40:00-05:00',
      },
    ])
  })

  test('the stub saw the Rally User-Agent for every city', async ({ request }, testInfo) => {
    await request.get('/api/conditions')
    const hits = await readHits(request, testInfo)
    for (const city of CITY_KEYS) {
      expect(hits.points[city], city).toBeGreaterThan(0)
      expect(hits.userAgent[city], city).toBe('Rally test app (hello@example.com)')
    }
  })
})
