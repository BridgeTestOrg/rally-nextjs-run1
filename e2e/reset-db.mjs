// Reset one e2e server's SQLite database before `next start`.
//
// Reads DATABASE_PATH and refuses (non-zero exit, nothing deleted) unless it
// resolves inside <repo>/test-results/e2e/. That guard keeps a stray value
// from ever deleting data/rally.db. Otherwise it deletes the file and its
// -wal and -shm siblings (missing files are fine) and creates the parent
// directory, so every run starts with an empty waitlist.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const E2E_ROOT = path.join(repoRoot, 'test-results', 'e2e')

/**
 * Resolve DATABASE_PATH against the repo root and check it is a file inside
 * test-results/e2e/. Returns { ok: true, file } or { ok: false, reason }.
 * @param {string | undefined} databasePath
 * @param {string} [root]
 * @param {string} [cwd]
 * @returns {{ ok: true, file: string } | { ok: false, reason: string }}
 */
export function resolveTarget(databasePath, root = E2E_ROOT, cwd = repoRoot) {
  if (databasePath === undefined || databasePath.trim() === '') {
    return { ok: false, reason: 'DATABASE_PATH is not set' }
  }
  const file = path.resolve(cwd, databasePath)
  const relative = path.relative(root, file)
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    return { ok: false, reason: 'DATABASE_PATH must point to a file inside test-results/e2e/' }
  }
  return { ok: true, file }
}

/**
 * Delete the database and its sidecars, then create the parent directory.
 * @param {string} file
 * @param {Pick<typeof fs, 'rmSync' | 'mkdirSync'>} [fsImpl]
 */
export function resetDatabase(file, fsImpl = fs) {
  for (const target of [file, `${file}-wal`, `${file}-shm`]) {
    fsImpl.rmSync(target, { force: true })
  }
  fsImpl.mkdirSync(path.dirname(file), { recursive: true })
}

/**
 * CLI entry: returns the process exit code.
 * @param {Record<string, string | undefined>} [env]
 * @param {Pick<typeof fs, 'rmSync' | 'mkdirSync'>} [fsImpl]
 * @param {{ error: (message: string) => void }} [log]
 */
export function main(env = process.env, fsImpl = fs, log = console) {
  const target = resolveTarget(env.DATABASE_PATH)
  if (!target.ok) {
    log.error(`reset-db: ${target.reason}; refusing to delete anything.`)
    return 1
  }
  resetDatabase(target.file, fsImpl)
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main()
}
