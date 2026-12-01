import { Suspense, type ReactElement } from "react";
import { SectionHeading } from "@/app/_components/SectionHeading";
import { content } from "@/lib/content";
import { FinderBody } from "./FinderBody";
import { FinderSkeleton } from "./FinderSkeleton";

export type FinderSectionProps = {
  /** Passed through unresolved from the page; `FinderBody` awaits it. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * No-JavaScript placement of the streamed finder (applies only when scripting
 * is off, because it lives in `<noscript>`).
 *
 * Under Cache Components, `/` is a partial prerender: the static shell (with
 * the skeleton) is sent first and `FinderBody` streams in afterwards as a
 * hidden segment at the end of `<body>`, which an inline script swaps into
 * place. Without JavaScript that swap never runs. These rules hide the
 * skeleton, show the server-rendered segment (found by the form's
 * `data-finder-form` marker) and use flex `order` to place it directly after
 * the `#courts` heading, styled like the section's own grid. Document order
 * of everything else is unchanged. The reveal sits in the `base` layer
 * because Tailwind's preflight hides `[hidden]` with a layered `!important`,
 * which an unlayered `!important` cannot override.
 */
const NO_SCRIPT_CSS = `
body{display:flex;flex-direction:column}
body>main{display:contents}
#courts~section,body>footer{order:2}
#courts{padding-bottom:0}
#courts [data-finder-skeleton]{display:none}
@layer base{body>div[hidden]:has(>[data-finder-form]){display:grid!important}}
body>div[hidden]:has(>[data-finder-form]){order:1;grid-template-columns:360px minmax(0,1fr);align-items:start;gap:28px;box-sizing:border-box;width:100%;padding:0 max(24px,calc((100% - 1112px)/2)) 72px;background:var(--color-paper)}
@media (max-width:1024px){body>div[hidden]:has(>[data-finder-form]){grid-template-columns:minmax(0,1fr);gap:36px}}
@media (max-width:768px){body>div[hidden]:has(>[data-finder-form]){padding-bottom:56px}}
@media (max-width:520px){body>div[hidden]:has(>[data-finder-form]){padding-inline:16px}}
`;

/**
 * The court finder (comps 08–11). The anchor, eyebrow and heading are static
 * and prerender with the page. Everything that reads the URL or the clock
 * lives in `FinderBody`, inside one Suspense boundary, so the page frame
 * never waits for it.
 *
 * The two-column grid sits on this static wrapper, so the skeleton and the
 * resolved body share it: a ~360px filter panel beside the results, stacked
 * at 1024px and below. The boundary and its children are never keyed by the
 * filters: a filter navigation is a transition, so the revealed form and
 * results stay on screen until the next body commits.
 */
export const FinderSection: (props: FinderSectionProps) => ReactElement = ({
  searchParams,
}) => {
  const { finder } = content;
  return (
    <section id="courts" aria-labelledby="courts-heading" className="rally-section bg-paper">
      <noscript>
        <style>{NO_SCRIPT_CSS}</style>
      </noscript>
      <div className="rally-container">
        <SectionHeading id="courts-heading" eyebrow={finder.eyebrow} heading={finder.heading} />
        <div className="mt-8 grid grid-cols-[360px_minmax(0,1fr)] items-start gap-7 at-lg:grid-cols-1 at-lg:gap-9">
          <Suspense fallback={<FinderSkeleton />}>
            <FinderBody searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </section>
  );
};
