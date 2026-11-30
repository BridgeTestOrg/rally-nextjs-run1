# RNX-8: Rally foundation (page frame, theme, shared building blocks)

## What changed

The create-next-app placeholder at `/` is replaced by the Rally page frame:
Header, Hero (CSS court drawing plus a time-zone "Near you" card), How it
works, FAQ and Footer, with heading-only shells for the Live, Finder and
Waitlist sections. It also adds the shared modules later Rally tickets build on.

## Why

This is the first feature of the Rally epic (RNX-7). Later tickets each fill in
one section folder, so the frame, theme, copy source, formatters, clock and
shared controls have to exist first, and every nav link and CTA must already
land on a real anchor.

## How it works

- **Copy.** `content/rally.json` is a byte-for-byte copy of
  `rally-brief/content/rally.json`. `lib/content.ts` exports it as `content`
  (typed from the JSON) plus `fill(template, values)`, which replaces each
  `{name}` with `String(values[name])` and leaves unknown placeholders as-is.
  No component contains user-facing copy.
- **Formatting.** `lib/format.ts` exports `time`, `hour`, `date` and
  `weekday`, each `(instant: Date, timeZone: string) => string`. They compose
  `Intl.DateTimeFormat("en-US", { timeZone }).formatToParts()` output with a
  plain ASCII space and a lower-case day period ("6:00 pm", "10 pm", "2 Nov",
  "Saturday"), and never read the process or browser zone.
- **Clock.** `lib/clock.ts` exports `now()`, the app's only clock reader. With
  `RALLY_NOW` unset it returns the real time. When it is set, the value must be
  an ISO date-time with `Z` or `±HH:MM`. Empty, malformed, offset-less or
  impossible values throw an `Error` that names `RALLY_NOW` without echoing the
  value. The variable is read on every call. Because `cacheComponents` is on,
  Server Components must call it only after `await connection()` inside a
  Suspense subtree. No Foundation component calls it.
- **Theme.** `app/layout.tsx` self-hosts Bricolage Grotesque (600, 800) and
  Inter (400–700) through `next/font/google` and sets title and description
  from `content.site`. `app/globals.css` defines `@theme` tokens for every
  `styles.md` colour, the radii and both font families. It also defines the
  shared `.rally-container` (1160px, 24px gutter, 16px at ≤520px) and
  `.rally-section` (72px, 56px at ≤768px) rules, the global focus ring
  (3px `#2563EB`, 2px offset) and a reduced-motion guard. The inclusive
  Tailwind variants `at-lg`, `at-md` and `at-sm` match at or below
  1024/768/520px. Tailwind's own `max-*` variants exclude the boundary width.
- **Hero card.** `HeroCard` is the only client component. It reads the
  browser time zone with `useSyncExternalStore` and a server snapshot of
  `null`, so the server HTML and hydration always show the default card, and
  Denver, Los Angeles and New York swap to their "Near you" entry afterwards.
  All card states share one grid cell, with inactive states invisible and
  `aria-hidden`, so the card is as tall as its tallest state and the swap
  causes no layout shift.
- **Court drawing.** `CourtArt` is markup plus `CourtArt.css`, a plain stylesheet with `court-art` prefixed class names (CSS Modules are not used because `next.config.ts` routes every `*.css` file through the Tailwind loader as global CSS). Only the
  drawing layer has `role="img"` and the label, and the card is its sibling,
  so its text stays readable to assistive technology.
- **Shared controls.** `Badge` (seven status variants with the `styles.md`
  colour pairs) and `Button` (`ball`, `ghost`, `court`). Button renders a link
  when given `href`, otherwise a `<button type="button">`. When `loading`, a
  link drops its `href` and click handler and keeps `aria-disabled`/`aria-busy`,
  and a button becomes `disabled` and `aria-busy`. Both show a spinner that
  stops under reduced motion.
- **Section shells.** `app/_sections/{live,finder,waitlist}/Section.tsx`
  render only a `SectionHeading`, with ids `live`, `courts` and `waitlist`.
  `FinderSection` accepts the page's `searchParams` promise without reading it.
  Only `app/page.tsx` imports these folders.

## Key files

| File | Role |
|---|---|
| `app/page.tsx` | Synchronous page frame. Awaits nothing and passes `searchParams` through. |
| `app/layout.tsx`, `app/globals.css` | Fonts, metadata, tokens, layout rules |
| `app/_components/*` | Header, Hero, CourtArt, HeroCard, HowItWorks, Faq, Footer, SectionHeading, Badge, Button |
| `app/_sections/*/Section.tsx` | Heading-only shells for later tickets |
| `lib/content.ts`, `lib/format.ts`, `lib/clock.ts` | Shared copy, formatting and clock |
| `content/rally.json`, `public/logo.svg` | Unmodified brief assets |

## Configuration impact

- `RALLY_NOW` (server only, optional) fixes the clock for `now()`.
- `.gitignore` adds `/data/rally.db*` for the later SQLite database.
- `next.config.ts` and `eslint.config.mjs` are unchanged.

## Validation

```sh
npm run lint
npm run build          # / prerenders as static with cacheComponents on
npm test
```
