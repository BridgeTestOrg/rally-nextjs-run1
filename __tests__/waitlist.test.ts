// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Worker } from 'node:worker_threads'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { migrate, openDb } from '@/lib/db'
import {
  EXISTING_SQL,
  INSERT_SQL,
  join,
  resultState,
  validate,
  type WaitlistState,
} from '@/lib/waitlist'

// Literal copies of content/rally.json strings: expectations never call the
// production code to compute themselves.
const ERRORS = {
  email: 'Enter an email address like sam@example.com.',
  city: 'Choose a city.',
  level: 'Choose a skill level.',
  server: 'Something went wrong. Try again in a minute.',
}

const handles: DatabaseSync[] = []
let dir: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rally-waitlist-'))
})

afterEach(() => {
  for (const db of handles.splice(0)) {
    try {
      db.close()
    } catch {
      // already closed by the test
    }
  }
  fs.rmSync(dir, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.resetModules()
})

function fresh(name = 'rally.db'): { db: DatabaseSync; file: string } {
  const file = path.join(dir, name)
  const db = openDb(file)
  handles.push(db)
  return { db, file }
}

function rows(db: DatabaseSync) {
  return db.prepare('SELECT email, city, level, created_at FROM waitlist ORDER BY id').all()
}

const INSTANT = new Date('2026-11-17T17:40:00-07:00')

describe('migration', () => {
  test('a fresh file is migrated to user_version 1 with the waitlist table and city index', () => {
    const { db } = fresh()
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 })
    const objects = db
      .prepare("SELECT type, name FROM sqlite_master WHERE name LIKE 'waitlist%' ORDER BY name")
      .all()
    expect(objects).toEqual([
      { type: 'table', name: 'waitlist' },
      { type: 'index', name: 'waitlist_city' },
    ])
  })

  test('opening twice is a no-op: one table, user_version still 1, rows kept', () => {
    const { db, file } = fresh()
    join({ email: 'a@example.com', city: 'hoboken', level: 'pro' }, INSTANT, db)
    db.close()
    const again = openDb(file)
    handles.push(again)
    expect(again.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 })
    expect(
      again.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'waitlist'").get(),
    ).toEqual({ n: 1 })
    expect(rows(again)).toHaveLength(1)
  })

  test('openDb creates missing parent directories and enables WAL with a busy timeout', () => {
    const { db } = fresh(path.join('nested', 'deeper', 'rally.db'))
    expect(fs.existsSync(path.join(dir, 'nested', 'deeper', 'rally.db'))).toBe(true)
    expect(db.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' })
    expect(db.prepare('PRAGMA busy_timeout').get()).toEqual({ timeout: 5000 })
  })

  test('the schema enforces unique email and the city and level allow-lists', () => {
    const { db } = fresh()
    const insert = db.prepare('INSERT INTO waitlist (email, city, level, created_at) VALUES (?, ?, ?, ?)')
    insert.run('a@example.com', 'hoboken', 'new', 'x')
    expect(() => insert.run('a@example.com', 'hoboken', 'new', 'x')).toThrow(/UNIQUE/)
    expect(() => insert.run('b@example.com', 'boston', 'new', 'x')).toThrow(/CHECK/)
    expect(() => insert.run('c@example.com', 'hoboken', 'expert', 'x')).toThrow(/CHECK/)
  })

  test('a failing migration rolls back every file in the run and rethrows', () => {
    const migrations = path.join(dir, 'migrations')
    fs.mkdirSync(migrations)
    fs.writeFileSync(path.join(migrations, '001_ok.sql'), 'CREATE TABLE first (id INTEGER);')
    fs.writeFileSync(path.join(migrations, '002_bad.sql'), 'CREATE TABLE second (id INTEGER); THIS IS NOT SQL;')
    const db = new DatabaseSync(path.join(dir, 'raw.db'))
    handles.push(db)

    expect(() => migrate(db, migrations)).toThrow()
    expect(db.isTransaction).toBe(false)
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 0 })
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toEqual([])
  })

  test('migrations apply in numeric order and only above the recorded version', () => {
    const migrations = path.join(dir, 'migrations')
    fs.mkdirSync(migrations)
    fs.writeFileSync(path.join(migrations, '010_third.sql'), 'INSERT INTO log VALUES (10);')
    fs.writeFileSync(path.join(migrations, '002_second.sql'), 'INSERT INTO log VALUES (2);')
    fs.writeFileSync(path.join(migrations, '001_first.sql'), 'CREATE TABLE log (v INTEGER);')
    fs.writeFileSync(path.join(migrations, 'README.md'), 'not a migration')
    const db = new DatabaseSync(path.join(dir, 'raw.db'))
    handles.push(db)

    migrate(db, migrations)
    expect(db.prepare('SELECT v FROM log ORDER BY rowid').all()).toEqual([{ v: 2 }, { v: 10 }])
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 10 })

    fs.writeFileSync(path.join(migrations, '011_fourth.sql'), 'INSERT INTO log VALUES (11);')
    migrate(db, migrations)
    expect(db.prepare('SELECT v FROM log ORDER BY rowid').all()).toEqual([{ v: 2 }, { v: 10 }, { v: 11 }])
  })

  function brokenMigrations(): void {
    const root = path.join(dir, 'app')
    fs.mkdirSync(path.join(root, 'migrations'), { recursive: true })
    fs.writeFileSync(path.join(root, 'migrations', '001_bad.sql'), 'NOT SQL;')
    vi.spyOn(process, 'cwd').mockReturnValue(root)
  }

  test('openDb closes its new handle and rethrows when migration fails', () => {
    brokenMigrations()
    const close = vi.spyOn(DatabaseSync.prototype, 'close')

    expect(() => openDb(path.join(dir, 'broken.db'))).toThrow(/syntax error/)
    expect(close).toHaveBeenCalledTimes(1)
  })

  test('a failing close never masks the original migration error', () => {
    brokenMigrations()
    vi.spyOn(DatabaseSync.prototype, 'close').mockImplementation(() => {
      throw new Error('close failed')
    })

    expect(() => openDb(path.join(dir, 'broken.db'))).toThrow(/syntax error/)
  })
})

describe('validate', () => {
  test('accepts a valid entry and trims the email', () => {
    expect(validate({ email: '  Sam@Example.com ', city: 'santa-monica', level: 'mid' })).toEqual({
      ok: true,
      value: { email: 'Sam@Example.com', city: 'santa-monica', level: 'mid' },
    })
  })

  test('reads FormData the same way', () => {
    const data = new FormData()
    data.set('email', 'sam@example.com')
    data.set('city', 'hoboken')
    data.set('level', 'pro')
    expect(validate(data)).toEqual({
      ok: true,
      value: { email: 'sam@example.com', city: 'hoboken', level: 'pro' },
    })
  })

  test.each(['sam@', 'sam', 'sam@example', 'sam @example.com', '', '   '])(
    'rejects the email %j with the email copy and keeps the raw value',
    (email) => {
      expect(validate({ email, city: 'hoboken', level: 'new' })).toEqual({
        ok: false,
        fieldErrors: { email: ERRORS.email },
        values: { email, city: 'hoboken', level: 'new' },
      })
    },
  )

  test('accepts a 254-character email and rejects 255', () => {
    const at254 = `${'a'.repeat(242)}@example.com`
    expect(at254).toHaveLength(254)
    expect(validate({ email: at254, city: 'hoboken', level: 'new' }).ok).toBe(true)
    const at255 = `a${at254}`
    expect(validate({ email: at255, city: 'hoboken', level: 'new' })).toMatchObject({
      ok: false,
      fieldErrors: { email: ERRORS.email },
    })
  })

  test('measures the length after trimming', () => {
    const at254 = `${'a'.repeat(242)}@example.com`
    expect(validate({ email: `  ${at254}  `, city: 'hoboken', level: 'new' }).ok).toBe(true)
  })

  test.each([
    ['unknown', 'boston'],
    ['missing', undefined],
    ['padded', ' hoboken'],
  ])('rejects a %s city without defaulting it', (_label, city) => {
    expect(validate({ email: 'sam@example.com', city, level: 'new' })).toEqual({
      ok: false,
      fieldErrors: { city: ERRORS.city },
      values: { email: 'sam@example.com', city: city ?? '', level: 'new' },
    })
  })

  test.each([
    ['unknown', 'expert'],
    ['missing', undefined],
  ])('rejects a %s level without defaulting it', (_label, level) => {
    expect(validate({ email: 'sam@example.com', city: 'hoboken', level })).toEqual({
      ok: false,
      fieldErrors: { level: ERRORS.level },
      values: { email: 'sam@example.com', city: 'hoboken', level: level ?? '' },
    })
  })

  test('returns every applicable error at once', () => {
    expect(validate({})).toEqual({
      ok: false,
      fieldErrors: { email: ERRORS.email, city: ERRORS.city, level: ERRORS.level },
      values: { email: '', city: '', level: '' },
    })
  })

  test('treats non-string values (numbers, files, inherited keys) as empty text', () => {
    const data = new FormData()
    data.set('email', new Blob(['sam@example.com']), 'email.txt')
    data.set('city', 'hoboken')
    data.set('level', 'new')
    expect(validate(data)).toMatchObject({ ok: false, values: { email: '' } })

    expect(validate({ email: 42, city: ['hoboken'], level: { toString: () => 'new' } })).toEqual({
      ok: false,
      fieldErrors: { email: ERRORS.email, city: ERRORS.city, level: ERRORS.level },
      values: { email: '', city: '', level: '' },
    })

    const inherited = Object.create({ email: 'sam@example.com', city: 'hoboken', level: 'new' })
    expect(validate(inherited)).toMatchObject({ ok: false, values: { email: '', city: '', level: '' } })
  })
})

describe('join', () => {
  test('places count per city inside the same transaction: 1, 2, then 1', () => {
    const { db } = fresh()
    expect(join({ email: 'a@example.com', city: 'highlands-ranch', level: 'new' }, INSTANT, db)).toEqual({
      kind: 'joined',
      city: 'highlands-ranch',
      place: 1,
    })
    expect(join({ email: 'b@example.com', city: 'highlands-ranch', level: 'mid' }, INSTANT, db)).toEqual({
      kind: 'joined',
      city: 'highlands-ranch',
      place: 2,
    })
    expect(join({ email: 'c@example.com', city: 'santa-monica', level: 'pro' }, INSTANT, db)).toEqual({
      kind: 'joined',
      city: 'santa-monica',
      place: 1,
    })
  })

  test('stores the trimmed, lower-cased email and the ISO instant', () => {
    const { db } = fresh()
    join({ email: '  Sam@Example.COM ', city: 'hoboken', level: 'mid' }, INSTANT, db)
    expect(rows(db)).toEqual([
      { email: 'sam@example.com', city: 'hoboken', level: 'mid', created_at: '2026-11-18T00:40:00.000Z' },
    ])
  })

  test('a duplicate in another case or with spaces returns the original row and changes nothing', () => {
    const { db } = fresh()
    join({ email: 'sam@example.com', city: 'highlands-ranch', level: 'new' }, INSTANT, db)
    const later = new Date('2026-12-01T09:00:00Z')

    expect(join({ email: '  SAM@example.com ', city: 'hoboken', level: 'pro' }, later, db)).toEqual({
      kind: 'duplicate',
      city: 'highlands-ranch',
      createdAt: '2026-11-18T00:40:00.000Z',
    })
    expect(rows(db)).toEqual([
      { email: 'sam@example.com', city: 'highlands-ranch', level: 'new', created_at: '2026-11-18T00:40:00.000Z' },
    ])
  })

  test('rolls back and rethrows when a statement fails', () => {
    const { db } = fresh()
    db.exec('DROP TABLE waitlist')
    expect(() => join({ email: 'a@example.com', city: 'hoboken', level: 'new' }, INSTANT, db)).toThrow()
    expect(db.isTransaction).toBe(false)
  })

  test('fails, rather than reporting a duplicate, when the conflicting row cannot be read', () => {
    const { db } = fresh()
    join({ email: 'a@example.com', city: 'hoboken', level: 'new' }, INSTANT, db)
    // A view that hides the row models a broken invariant without editing the module.
    const prepare = db.prepare.bind(db)
    vi.spyOn(db, 'prepare').mockImplementation((sql: string) =>
      sql === EXISTING_SQL ? prepare("SELECT city, created_at FROM waitlist WHERE email = ? AND 0") : prepare(sql),
    )
    expect(() => join({ email: 'a@example.com', city: 'hoboken', level: 'new' }, INSTANT, db)).toThrow(
      /conflicting row/,
    )
    expect(db.isTransaction).toBe(false)
  })

  test('the same email from 20 workers at once is stored once and inserted by exactly one', async () => {
    const { db, file } = fresh()
    db.close()

    const WORKERS = 20
    // [0] = workers ready, [1] = go flag.
    const shared = new SharedArrayBuffer(8)
    const gate = new Int32Array(shared)
    const code = `
      const { workerData, parentPort } = require('node:worker_threads')
      const { DatabaseSync } = require('node:sqlite')
      const db = new DatabaseSync(workerData.file)
      db.exec('PRAGMA busy_timeout = 10000')
      const gate = new Int32Array(workerData.shared)
      Atomics.add(gate, 0, 1)
      Atomics.notify(gate, 0)
      while (Atomics.load(gate, 1) === 0) Atomics.wait(gate, 1, 0, 50)
      let returned = false
      try {
        db.exec('BEGIN IMMEDIATE')
        const row = db.prepare(workerData.sql).get('race@example.com', 'hoboken', 'mid', '2026-11-18T00:40:00.000Z')
        db.exec('COMMIT')
        returned = row !== undefined
        parentPort.postMessage({ returned })
      } catch (error) {
        parentPort.postMessage({ error: String(error && error.message) })
      } finally {
        db.close()
      }
    `
    const results = Array.from(
      { length: WORKERS },
      () =>
        new Promise<{ returned?: boolean; error?: string }>((resolve, reject) => {
          const worker = new Worker(code, { eval: true, workerData: { file, shared, sql: INSERT_SQL } })
          let outcome: { returned?: boolean; error?: string } | undefined
          worker.once('message', (message) => (outcome = message))
          worker.once('error', reject)
          // Settle only after the worker closed its connection and exited.
          worker.once('exit', () => (outcome ? resolve(outcome) : reject(new Error('worker sent no result'))))
        }),
    )
    while (Atomics.load(gate, 0) < WORKERS) await new Promise((r) => setTimeout(r, 5))
    Atomics.store(gate, 1, 1)
    Atomics.notify(gate, 1)
    const outcomes = await Promise.all(results)

    expect(outcomes.filter((o) => o.error)).toEqual([])
    expect(outcomes.filter((o) => o.returned)).toHaveLength(1)
    const check = new DatabaseSync(file)
    handles.push(check)
    check.exec('PRAGMA busy_timeout = 5000')
    expect(check.prepare("SELECT COUNT(*) AS n FROM waitlist WHERE email = 'race@example.com'").get()).toEqual({
      n: 1,
    })
  }, 30_000)
})

describe('resultState', () => {
  test('a join maps to the joined state with the city label and place', () => {
    expect(resultState('Sam@example.com', { kind: 'joined', city: 'santa-monica', place: 3 })).toEqual({
      status: 'joined',
      email: 'Sam@example.com',
      cityLabel: 'Santa Monica, CA',
      place: 3,
    })
  })

  test("a duplicate's date is the stored instant in the stored city's zone", () => {
    // RALLY_NOW in the e2e config: 17 Nov in Denver.
    expect(
      resultState('sam@example.com', {
        kind: 'duplicate',
        city: 'highlands-ranch',
        createdAt: '2026-11-18T00:40:00.000Z',
      }),
    ).toEqual({
      status: 'duplicate',
      email: 'sam@example.com',
      cityLabel: 'Highlands Ranch, CO',
      date: '17 Nov',
    })
    // 06:30Z is 23:30 on 17 Nov in Denver but 01:30 on 18 Nov in New York.
    const createdAt = '2026-11-18T06:30:00.000Z'
    expect(resultState('sam@example.com', { kind: 'duplicate', city: 'highlands-ranch', createdAt })).toMatchObject({
      date: '17 Nov',
    })
    expect(resultState('sam@example.com', { kind: 'duplicate', city: 'hoboken', createdAt })).toMatchObject({
      cityLabel: 'Hoboken, NJ',
      date: '18 Nov',
    })
  })
})

describe('joinWaitlist action', () => {
  async function loadAction(databasePath: string, rallyNow = '2026-11-17T17:40:00-07:00') {
    vi.stubEnv('DATABASE_PATH', databasePath)
    vi.stubEnv('RALLY_NOW', rallyNow)
    vi.resetModules()
    return (await import('@/app/_sections/waitlist/actions')).joinWaitlist
  }

  function form(values: Record<string, string>): FormData {
    const data = new FormData()
    for (const [key, value] of Object.entries(values)) data.set(key, value)
    return data
  }

  const IDLE: WaitlistState = { status: 'idle' }

  function silenceConsole() {
    return (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    )
  }

  test('returns validation errors with raw values before touching the clock or database', async () => {
    const file = path.join(dir, 'never-created', 'rally.db')
    const joinWaitlist = await loadAction(file, 'not a date')
    expect(await joinWaitlist(IDLE, form({ email: 'sam@', city: 'hoboken', level: 'pro' }))).toEqual({
      status: 'error',
      fieldErrors: { email: ERRORS.email },
      values: { email: 'sam@', city: 'hoboken', level: 'pro' },
    })
    expect(fs.existsSync(path.dirname(file))).toBe(false)
  })

  test('joins at the fixed clock, then reports the duplicate with the stored city and its local date', async () => {
    const file = path.join(dir, 'rally.db')
    const joinWaitlist = await loadAction(file)

    expect(
      await joinWaitlist(IDLE, form({ email: ' Sam@Example.com ', city: 'highlands-ranch', level: 'mid' })),
    ).toEqual({ status: 'joined', email: 'Sam@Example.com', cityLabel: 'Highlands Ranch, CO', place: 1 })

    expect(await joinWaitlist(IDLE, form({ email: 'sam@example.com', city: 'hoboken', level: 'pro' }))).toEqual({
      status: 'duplicate',
      email: 'sam@example.com',
      cityLabel: 'Highlands Ranch, CO',
      date: '17 Nov',
    })

    const check = new DatabaseSync(file)
    handles.push(check)
    expect(rows(check)).toEqual([
      { email: 'sam@example.com', city: 'highlands-ranch', level: 'mid', created_at: '2026-11-18T00:40:00.000Z' },
    ])
  })

  test('a database failure returns the server error with raw values and logs nothing', async () => {
    // A directory where the database file should be: opening it fails.
    const file = path.join(dir, 'is-a-directory')
    fs.mkdirSync(file)
    const joinWaitlist = await loadAction(file)
    const spies = silenceConsole()

    expect(
      await joinWaitlist(IDLE, form({ email: ' secret@example.com ', city: 'hoboken', level: 'new' })),
    ).toEqual({
      status: 'error',
      fieldErrors: {},
      values: { email: ' secret@example.com ', city: 'hoboken', level: 'new' },
      serverError: ERRORS.server,
    })
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })

  test('a lock held past the busy timeout returns the server error without retrying', async () => {
    const { db, file } = fresh()
    const joinWaitlist = await loadAction(file)
    // Open the action's shared connection first, then hold the write lock.
    await joinWaitlist(IDLE, form({ email: 'first@example.com', city: 'hoboken', level: 'new' }))
    const { getDb } = await import('@/lib/db')
    getDb().exec('PRAGMA busy_timeout = 50')
    db.exec('BEGIN IMMEDIATE')
    const spies = silenceConsole()

    try {
      expect(await joinWaitlist(IDLE, form({ email: 'second@example.com', city: 'hoboken', level: 'new' }))).toEqual(
        {
          status: 'error',
          fieldErrors: {},
          values: { email: 'second@example.com', city: 'hoboken', level: 'new' },
          serverError: ERRORS.server,
        },
      )
    } finally {
      db.exec('ROLLBACK')
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
    expect(rows(db)).toHaveLength(1)
    getDb().close()
  })

  test('an invalid fixed clock returns the server error and stores nothing', async () => {
    const file = path.join(dir, 'rally.db')
    const joinWaitlist = await loadAction(file, 'tomorrow')
    silenceConsole()
    expect(await joinWaitlist(IDLE, form({ email: 'sam@example.com', city: 'hoboken', level: 'new' }))).toMatchObject({
      status: 'error',
      serverError: ERRORS.server,
    })
    expect(fs.existsSync(file)).toBe(false)
  })
})
