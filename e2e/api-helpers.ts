import type { APIRequestContext, TestInfo } from '@playwright/test'

/** The stub's read-only request counts, per city. */
export type StubHits = {
  points: Record<'CO' | 'CA' | 'NJ', number>
  hourly: Record<'CO' | 'CA' | 'NJ', number>
  userAgent: Record<'CO' | 'CA' | 'NJ', string | null>
}

export const CITY_KEYS = ['CO', 'CA', 'NJ'] as const

/** The documented keys of one `/api/conditions` entry. */
export const CONDITIONS_KEYS = ['available', 'city', 'nextOpen', 'rainPct', 'state', 'tempF', 'updatedAt', 'verdict', 'windMph']

/** The documented keys of one `/api/courts` entry. */
export const COURTS_KEYS = ['city', 'closedReason', 'courts', 'id', 'lights', 'name', 'openNow', 'parking', 'slots', 'state', 'status', 'timezone']

/** The next open slot in each city at RALLY_NOW (comps 04, 06, 07). */
export const NEXT_OPEN = [
  { courtId: 'northridge-park', time: '2026-11-17T18:00:00-07:00' },
  { courtId: 'ocean-park', time: '2026-11-17T17:00:00-08:00' },
  { courtId: 'pier-a-park', time: '2026-11-17T20:30:00-05:00' },
]

/** This project's own weather stub (playwright.config.ts `metadata.stubURL`). */
export function stubURL(testInfo: TestInfo): string {
  const url = testInfo.project.metadata?.stubURL
  if (typeof url !== 'string') throw new Error(`project ${testInfo.project.name} has no metadata.stubURL`)
  return url
}

export async function readHits(request: APIRequestContext, testInfo: TestInfo): Promise<StubHits> {
  const res = await request.get(`${stubURL(testInfo)}/__hits`)
  if (!res.ok()) throw new Error(`/__hits returned ${res.status()}`)
  return res.json()
}

/** Per-city growth between two hit readings. */
export function delta(before: StubHits, after: StubHits, kind: 'points' | 'hourly') {
  return Object.fromEntries(CITY_KEYS.map((city) => [city, after[kind][city] - before[kind][city]]))
}
