// @vitest-environment node
import path from 'node:path'
import { describe, expect, test, vi } from 'vitest'
import { E2E_ROOT, main, resetDatabase, resolveTarget } from '../e2e/reset-db.mjs'

const repoRoot = path.resolve(__dirname, '..')

function fakeFs() {
  return { rmSync: vi.fn(), mkdirSync: vi.fn() }
}

describe('resolveTarget', () => {
  test('refuses an unset or blank DATABASE_PATH', () => {
    expect(resolveTarget(undefined)).toEqual({ ok: false, reason: expect.stringContaining('not set') })
    expect(resolveTarget('  ')).toMatchObject({ ok: false })
  })

  test('refuses paths outside test-results/e2e/', () => {
    for (const p of ['data/rally.db', 'test-results/rally.db', '/tmp/rally.db', 'test-results/e2e-other/rally.db']) {
      expect(resolveTarget(p)).toMatchObject({ ok: false })
    }
  })

  test('refuses traversal out of the e2e root and the root itself', () => {
    expect(resolveTarget('test-results/e2e/../../data/rally.db')).toMatchObject({ ok: false })
    expect(resolveTarget('test-results/e2e')).toMatchObject({ ok: false })
  })

  test('accepts repo-relative and absolute paths inside the e2e root', () => {
    expect(resolveTarget('test-results/e2e/default/rally.db')).toEqual({
      ok: true,
      file: path.join(repoRoot, 'test-results', 'e2e', 'default', 'rally.db'),
    })
    const absolute = path.join(E2E_ROOT, 'waitlist', 'rally.db')
    expect(resolveTarget(absolute)).toEqual({ ok: true, file: absolute })
  })
})

describe('resetDatabase', () => {
  test('removes the file and both sidecars, ignoring missing ones, then creates the parent', () => {
    const fs = fakeFs()
    const file = path.join(E2E_ROOT, 'default', 'rally.db')
    resetDatabase(file, fs)
    expect(fs.rmSync.mock.calls).toEqual([
      [file, { force: true }],
      [`${file}-wal`, { force: true }],
      [`${file}-shm`, { force: true }],
    ])
    expect(fs.mkdirSync).toHaveBeenCalledWith(path.dirname(file), { recursive: true })
  })
})

describe('main', () => {
  test('exits non-zero and deletes nothing when DATABASE_PATH is unset', () => {
    const fs = fakeFs()
    const log = { error: vi.fn() }
    expect(main({}, fs, log)).toBe(1)
    expect(fs.rmSync).not.toHaveBeenCalled()
    expect(fs.mkdirSync).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining('DATABASE_PATH'))
  })

  test('exits non-zero and deletes nothing for data/rally.db', () => {
    const fs = fakeFs()
    expect(main({ DATABASE_PATH: 'data/rally.db' }, fs, { error: vi.fn() })).toBe(1)
    expect(fs.rmSync).not.toHaveBeenCalled()
  })

  test('resets a valid path and exits 0', () => {
    const fs = fakeFs()
    expect(main({ DATABASE_PATH: 'test-results/e2e/waitlist/rally.db' }, fs, { error: vi.fn() })).toBe(0)
    expect(fs.rmSync).toHaveBeenCalledTimes(3)
    expect(fs.mkdirSync).toHaveBeenCalledWith(path.join(E2E_ROOT, 'waitlist'), { recursive: true })
  })
})
