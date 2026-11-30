# RNX-12 — Waitlist: SQLite migration, server action, form states and no-JS post

## What changed

The `#waitlist` section went from Foundation's heading-only shell to the working
"Get on the court list" waitlist:

| File | Role |
|---|---|
| `migrations/001_waitlist.sql` | Creates `waitlist` (`email` UNIQUE, CHECK allow-lists on `city` and `level`, `created_at`) and the `waitlist_city` index. Plain DDL; no transaction statements. |
| `lib/db.ts` | `openDb(path)`, `migrate(db)` and the lazy singleton `getDb()` on the built-in `node:sqlite` `DatabaseSync`. |
| `lib/waitlist.ts` | `CITIES`, `LEVELS`, `CITY_TIME_ZONE`, `validate()`, `join()`, the `WaitlistState` union, the shared SQL (`INSERT_SQL`, `PLACE_SQL`, `EXISTING_SQL`) and `resultState()` (outcome → panel state). |
| `app/_sections/waitlist/actions.ts` | `'use server'` `joinWaitlist(prev, formData)`. |
| `app/_sections/waitlist/WaitlistForm.tsx` | `'use client'` form using `useActionState` (comps 13–15). |
| `app/_sections/waitlist/Result.tsx` | Success (comp 17) and duplicate (comp 16) panels. |
| `app/_sections/waitlist/Section.tsx` | Lead, perks and the form card on the court-green band. |
| `next.config.ts` | `outputFileTracingIncludes: { '/*': ['./migrations/**/*.sql'] }`. |
| `__tests__/sections.test.tsx` | The waitlist is no longer a shell, so it left the "shell renders only its heading" table. |
| `__tests__/waitlist.test.ts` | Node-environment tests on temp databases: migration, validation, `join()` (incl. a 20-worker concurrent insert), duplicate mapping and the action's error paths. |
| `__tests__/waitlist-ui.test.tsx` | jsdom tests for the section, form states, focus, live regions, double-submit guard and result panels (the action is mocked). |
| `e2e/waitlist.waitlist.spec.ts` | Browser tests in the `waitlist` project: error, success, duplicate, joining/double press, reduced motion, sizes, keyboard, no-JS posts, comp captures. |

## How it works

**Schema and migrations.** `migrate(db)` takes `BEGIN IMMEDIATE`, then reads
`PRAGMA user_version`, applies each `migrations/NNN_*.sql` with a higher number in
numeric order, bumps `user_version` after each, and commits once. A failure rolls
back and rethrows the original error. Because the version is read under the write
lock, two processes migrating at once are safe: the second waits, then sees the new
version and does nothing.

**Connection.** `openDb(path)` creates the parent directory, opens the file, sets
`PRAGMA busy_timeout=5000` *before* `PRAGMA journal_mode=WAL`, and migrates. If any
of that throws, the new handle is closed (a failing `close()` never masks the
original error). `getDb()` opens `process.env.DATABASE_PATH ?? 'data/rally.db'` on
first call — never at import — and memoizes only a successfully opened handle.

**Joining.** `join(entry, instant, db = getDb())` lower-cases and trims the email and
stores `instant.toISOString()`. In one `BEGIN IMMEDIATE` transaction it runs
`INSERT … ON CONFLICT(email) DO NOTHING RETURNING created_at` first (no read before
write). A returned row means this request inserted, so it counts the city's rows for
the place. No row means a duplicate, so it reads the original `city`/`created_at`
and returns those; the stored row is never changed. The module never reads the clock.

**Action.** `joinWaitlist` validates first (before the clock or DB). Valid input goes
to `join(value, now())`. A duplicate's city label and date come from the **stored**
city, with the date formatted in that city's zone (`format.date`). Any clock, DB,
migration or lock failure returns the generic `errors.server` state with the
visitor's raw values. Nothing is logged, nothing is retried and no email is sent.

**Form.**
- One native `<form action={formAction} noValidate>` serves both the hydrated path
  and the no-JS POST. There is no permalink, so a native post returns to the current
  URL, query string included.
- The fields are uncontrolled and keyed on a counter of returned states. Each error
  remounts them with `defaultValue`/`defaultChecked` from the submitted values, so
  React 19's form reset cannot clear them. A missing or unknown city or level stays
  unselected.
- A `submittingRef`, set synchronously in `onSubmit`, drops a second press before
  `pending` renders. It is released once the action settles.
- A visually hidden `role="status"` region (holding "Joining…" while pending) and the
  result `aria-live` region sit outside the keyed fields and exist from first render.
- After an error, focus moves to the first invalid field (email, city, then the first
  level radio). Results and server-only errors never take focus.
- The level radios are native. Each covers its segment when checked or focused, so
  the 3px focus ring and the 44px height belong to the focused control, and collapses
  otherwise, so Tab reaches the group exactly once.

**Section.** It stays a synchronous Server Component that reads nothing at request
time, so `/` still prerenders as static (`○ /` in `next build`).

## Deployment assumptions

- Run one writable Node host. Every writer process uses the same SQLite file at
  `DATABASE_PATH`, on a durable, writable volume. Deduplication and per-city places
  rely on that single file. Independently scaled instances are out of scope.
- Start the app from the repository root, so `migrations/` resolves from
  `process.cwd()`.
- `data/rally.db` and its `-wal`/`-shm` sidecars stay git-ignored (Foundation's rule).
- There is no new environment setting and no new dependency.

## Validation

```sh
npm run lint
npm test                       # includes __tests__/waitlist.test.ts (temp DBs under os.tmpdir()) and waitlist-ui.test.tsx
npm run build                  # / stays static; .next/server/app/page.js.nft.json lists migrations/001_waitlist.sql
npx playwright test            # the waitlist project runs e2e/waitlist.waitlist.spec.ts
```
