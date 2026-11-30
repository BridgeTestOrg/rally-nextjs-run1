import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * The waitlist's SQLite connection and versioned migration runner, on the
 * built-in `node:sqlite` driver (Node 24; no native dependency).
 *
 * Operational contract:
 * - Deduplication and per-city places assume ONE writable Node host, with
 *   every writer process using the same SQLite file (`DATABASE_PATH`, default
 *   `data/rally.db`) on a durable, writable volume. Independently scaled
 *   instances with separate files are out of scope.
 * - The app starts from the repository root, so `migrations/` resolves from
 *   `process.cwd()`. `next.config.ts` traces `migrations/**\/*.sql` into the
 *   server output so the files ship with a standalone build.
 * - `data/rally.db` and its `-wal`/`-shm` sidecars are git-ignored.
 *
 * Nothing here runs at import time, and this module never logs SQL or its
 * parameters. It has no `server-only` import because tests and the Playwright
 * spec import it directly; only the waitlist server action imports it in app
 * code, so it never reaches a client bundle.
 */

const MIGRATION_FILE = /^(\d{3})_[^/\\]+\.sql$/;

type Migration = { version: number; file: string };

/** The repository's migrations directory, resolved from the working directory. */
export function migrationsDir(): string {
  return path.join(process.cwd(), "migrations");
}

function listMigrations(dir: string): Migration[] {
  const migrations: Migration[] = [];
  for (const name of fs.readdirSync(dir)) {
    const match = MIGRATION_FILE.exec(name);
    if (match) migrations.push({ version: Number(match[1]), file: path.join(dir, name) });
  }
  migrations.sort((a, b) => a.version - b.version);
  for (let i = 1; i < migrations.length; i += 1) {
    if (migrations[i].version === migrations[i - 1].version) {
      throw new Error(`Duplicate migration version ${migrations[i].version}`);
    }
  }
  return migrations;
}

function rollbackQuietly(db: DatabaseSync): void {
  try {
    db.exec("ROLLBACK");
  } catch {
    // Keep the original failure; a failed rollback must not mask it.
  }
}

/**
 * Apply every `NNN_*.sql` migration newer than `PRAGMA user_version`, in
 * numeric order, inside one `BEGIN IMMEDIATE` transaction.
 *
 * The version is read only after the write lock is held, so a second process
 * migrating the same file waits on the lock and then sees the bumped version
 * (a no-op). On any failure the transaction is rolled back and the original
 * error is rethrown.
 */
export function migrate(db: DatabaseSync, dir: string = migrationsDir()): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
    let current = Number(row.user_version);
    for (const migration of listMigrations(dir)) {
      if (migration.version <= current) continue;
      db.exec(fs.readFileSync(migration.file, "utf8"));
      // An integer parsed from the file name, never caller input.
      db.exec(`PRAGMA user_version = ${migration.version}`);
      current = migration.version;
    }
    db.exec("COMMIT");
  } catch (error) {
    rollbackQuietly(db);
    throw error;
  }
}

/**
 * Open (creating if needed) the database at `file` and migrate it.
 *
 * `busy_timeout` is set before `journal_mode=WAL` so the WAL switch itself
 * waits on a concurrent writer instead of failing. If setup or migration
 * throws, the new handle is closed and the original error rethrown.
 */
export function openDb(file: string): DatabaseSync {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec("PRAGMA journal_mode = WAL");
    migrate(db);
    return db;
  } catch (error) {
    try {
      db.close();
    } catch {
      // Keep the original failure.
    }
    throw error;
  }
}

let shared: DatabaseSync | undefined;

/**
 * The process-wide connection, opened lazily on first call from
 * `DATABASE_PATH` (default `data/rally.db`). Only a successfully opened and
 * migrated handle is memoized, so a failed open is retried on the next call.
 */
export function getDb(): DatabaseSync {
  if (!shared) shared = openDb(process.env.DATABASE_PATH ?? "data/rally.db");
  return shared;
}
