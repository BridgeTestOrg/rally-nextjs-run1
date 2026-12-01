import { content } from "@/lib/content";

const BAR = "rounded-input bg-line/60";

/**
 * Motionless placeholders for the finder's two grid cells while
 * `FinderBody` streams in: the filter panel and the results column at
 * roughly their resolved heights, so the page below does not jump. Only the
 * first load shows it; filter navigations keep the previous results.
 */
export function FinderSkeleton() {
  return (
    <>
      <div
        data-finder-skeleton=""
        className="min-w-0 rounded-card bg-ground p-5 at-sm:p-4"
      >
        <div role="status" aria-live="polite" className="sr-only">
          <progress aria-label={content.finder.formLabel} />
        </div>
        <div aria-hidden="true" className="grid gap-5">
          {[0, 1, 2].map((group) => (
            <div key={group}>
              <div className={`h-[18px] w-16 ${BAR}`} />
              <div className="mt-2.5 h-[52px] rounded-input border border-line bg-paper" />
            </div>
          ))}
          <div>
            <div className={`h-[18px] w-24 ${BAR}`} />
            <div className="mt-2.5 grid">
              <div className="flex min-h-11 items-center gap-3 pl-1">
                <div className={`size-5 ${BAR}`} />
                <div className={`h-4 w-36 ${BAR}`} />
              </div>
              <div className="flex min-h-11 items-center gap-3 pl-1">
                <div className={`size-5 ${BAR}`} />
                <div className={`h-4 w-28 ${BAR}`} />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div aria-hidden="true" data-finder-skeleton="" className="min-w-0">
        <div className="flex min-h-11 items-center">
          <div className={`h-5 w-48 ${BAR}`} />
        </div>
        <div className={`mt-3 h-4 w-44 ${BAR}`} />
        <div className="mt-3 grid gap-3.5">
          {[0, 1, 2].map((card) => (
            <div key={card} className="h-[145px] rounded-card border border-line bg-paper" />
          ))}
        </div>
      </div>
    </>
  );
}
