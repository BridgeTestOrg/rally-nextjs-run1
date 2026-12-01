# RNX-11 — Court finder: URL-driven filters, results, closed courts and empty state

## What changed

The `#courts` section went from Foundation's heading-only shell to the working
"Find an open court" finder (comps 08–11):

| File | Role |
|---|---|
| `app/_sections/finder/Section.tsx` | Keeps the export, props, `id="courts"` and the static heading. Adds the two-column grid (≈360px filters, 28px gap, results; one column at ≤1024px), `<Suspense fallback={<FinderSkeleton />}>` around `<FinderBody />`, and the `<noscript>` placement styles (see below). |
| `app/_sections/finder/FinderBody.tsx` | Async Server Component: `await searchParams` → `await connection()` → `parseFilters(params)` → `queryCourts(filters, now())`. Renders `FilterForm` and `Results` as the grid's two cells. |
| `app/_sections/finder/FinderSkeleton.tsx` | Motionless placeholders at about the resolved heights, plus a polite `role="status"` with an indeterminate `<progress>` labelled `content.finder.formLabel`. |
| `app/_sections/finder/FilterForm.tsx` | `'use client'` `next/form` GET form (`action="/"`, `scroll={false}`, `replace`). Radio groups for `state`, `day`, `time`; checkboxes `lights=1`, `parking=1`; submit on change; `<noscript>` "Show courts" button; navigation reconciliation. |
| `app/_sections/finder/Results.tsx` | The announced summary (count line + local-time note), the "Clear filters" text link, the row list, and the dashed empty state with the court-green `Button`. |
| `app/_sections/finder/CourtRow.tsx` | Name, meta, status (`row.statusText` verbatim), `Badge` (`open` / `closed`) and the time chips in the court's own zone. |

No file under `lib/`, `app/page.tsx`, `content/`, `app/globals.css`, the
Playwright config or other sections changed.

## How it works

**Server.** The heading and grid prerender with the page. Only `FinderBody`
reads the request: it awaits the `searchParams` promise the page passes
through, calls `connection()`, and only then reads the clock through
`now()` (`lib/clock.ts`). Raw query values go only into `parseFilters`; every
lookup into content or data uses its parsed output, so `?day=friday` renders
the defaults and never throws. Rows come from `queryCourts` in file order and
are rendered without re-sorting or re-filtering. Unexpected data errors are not
caught, so they reach the app's error handling instead of looking like an empty
result.

**Form.** The inputs are uncontrolled (`defaultChecked` from the parsed
filters), and the form is never keyed, so focus stays on the changed input.
`onChange` calls `requestSubmit()`. `next/form` then does a client navigation
to `/?state=…&day=…&time=…[&lights=1][&parking=1]`, using `replace` and
keeping the scroll position. Navigations are transitions, so the revealed form
and results stay on screen until the new body commits; the skeleton shows only
on first load.

**Reconciliation.** The URL is the only filter state. `FinderBody` passes the
committed query string (from the same request as `filters`) to the form.
`onSubmit` records only the latest submitted query (normalized: keys sorted,
repeats kept) in a ref. It also re-assigns each input's own `checked`, which
marks it dirty, so an older commit's `defaultChecked` cannot flip it. A commit
effect skips a commit whose query is not the latest submission. On the matching
commit it sets each input's `checked` to the committed filters and never calls
`focus()`. `popstate` (Back/Forward) clears the pending marker and re-applies
the committed props. Both "Clear filters" links are plain `<a href="/#courts">`
(the merged `Button` renders `<a>`), so Clear is a document navigation that
remounts the form from the destination's own server render.

**Results.** `aria-live="polite"` and `aria-atomic="true"` sit on one stable
element. It holds the count line (`countOne` / `countMany` / `countNone` with
`dayPhrases`), a visually hidden summary of the applied filters (built from
`content.finder` labels), and `localNote`. The "Clear filters" text link sits
beside it, outside the region. The dashed empty box appears only when
`rows.length === 0`. All-closed results list the closed rows under "No courts
open …".

**Accessibility.** Each radio segment and checkbox row is a label at least
44px tall. Each radio collapses to zero size unless it is checked or focused,
when it covers its segment. The checkbox always covers its row. Either way, the
global 3px `#2563EB` ring with a 2px offset draws on the visible segment or
row, and Tab reaches only full-size controls. The "Clear filters" text link is
44px tall.

## No-JavaScript rendering

With `cacheComponents` on, `/` is a partial prerender. The static shell
(including the skeleton) is sent first, and `FinderBody` streams in afterwards
as a hidden `<div hidden id="S:…">` at the end of `<body>`. An inline script
then swaps it into place. With JavaScript disabled, that swap never runs.

`Section.tsx` therefore puts a `<style>` inside `<noscript>`, so it applies
only when scripting is off. It hides the skeleton and shows the streamed
segment, which it finds by the form's `data-finder-form` marker rather than by
React's positional id. It then uses flex `order` (`body` becomes a column flex
container and `main` uses `display: contents`) to place the segment directly
after the `#courts` heading, with the section's grid, gutters, padding and
breakpoints. The reveal rule lives in the `base` layer, because Tailwind's
preflight hides `[hidden]` with a layered `!important`.

With JavaScript off, the server-rendered form and rows therefore appear where
the finder belongs, the "Show courts" button submits a plain GET to `/`, and
the response renders the same rows. With JavaScript on, the `<noscript>`
content is inert.

## Validation

```sh
TZ=UTC npm test                 # __tests__/finder.test.tsx and the existing unit suite
npm run lint
npm run build                   # "/" builds as a Partial Prerender (◐), with no Cache Components error
npm run test:e2e                # e2e/finder.spec.ts ("finder from a URL", …) and the existing specs
```

With `RALLY_NOW=2026-11-17T17:40:00-07:00`, `/` shows "4 courts open today":
Northridge, Ocean, Memorial and Pier A, plus Church Square as a closed row.
`/?state=CO&day=tomorrow` shows Northridge and Redstone ("2 courts open
tomorrow"). `/?day=sat` shows Memorial Park "Closed Saturday for resurfacing".
`/?state=NJ&day=today&time=am&lights=1&parking=1` shows the empty state.
