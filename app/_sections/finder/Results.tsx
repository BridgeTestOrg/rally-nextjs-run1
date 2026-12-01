import { Button } from "@/app/_components/Button";
import { content, fill } from "@/lib/content";
import type { CourtRow as CourtRowData } from "@/lib/courts";
import type { DayFilter, Filters } from "@/lib/filters";
import { CourtRow } from "./CourtRow";

/** Where both "Clear filters" links go: the default finder. */
export const CLEAR_HREF = "/#courts";

type ResultsProps = {
  /** `queryCourts` rows, in the order it returned them. */
  rows: CourtRowData[];
  /** `queryCourts` count: the rows that are not closed. */
  count: number;
  day: DayFilter;
  /** The applied filters, announced as context with the count. */
  filters?: Filters;
};

/** "4 courts open today", "1 court open tomorrow", "No courts open on Saturday". */
export function countLine(count: number, day: DayFilter): string {
  const { finder } = content;
  const template =
    count === 0 ? finder.countNone : count === 1 ? finder.countOne : finder.countMany;
  return fill(template, { count, day: finder.dayPhrases[day] });
}

/** The applied filters as "State: CO, Day: Tomorrow, …", from content labels only. */
function appliedFilters(filters: Filters): string {
  const { finder } = content;
  const { groups } = finder;
  const parts = [
    `${groups.state}: ${finder.states[filters.state]}`,
    `${groups.day}: ${finder.days[filters.day]}`,
    `${groups.time}: ${finder.times[filters.time]}`,
  ];
  const must = [
    filters.lights ? finder.lights : null,
    filters.parking ? finder.parking : null,
  ].filter((s): s is string => s !== null);
  if (must.length > 0) parts.push(`${groups.mustHave}: ${must.join(", ")}`);
  return parts.join(", ");
}

/**
 * The results column (comps 08–11): the announced summary (count line and
 * local-time note) with the "Clear filters" text link beside it, then the
 * court rows or, only when no row came back, the dashed empty box.
 *
 * The summary region is the same element in every state, so a filter
 * navigation updates its text in place and screen readers announce it. The
 * link sits outside it so it is not re-announced.
 */
export function Results({ rows, count, day, filters }: ResultsProps) {
  const { finder } = content;
  return (
    <div className="min-w-0">
      <div className="flex items-start justify-between gap-x-4">
        <div
          aria-live="polite"
          aria-atomic="true"
          data-finder-summary=""
          className="min-w-0 flex-1"
        >
          <p className="m-0 flex min-h-11 items-center text-base leading-snug font-bold text-ink">
            {countLine(count, day)}
          </p>
          {filters ? <p className="sr-only">{appliedFilters(filters)}</p> : null}
          <p className="m-0 mt-3 text-[13px] leading-snug text-muted">{finder.localNote}</p>
        </div>
        <a
          href={CLEAR_HREF}
          data-finder-clear=""
          className="inline-flex min-h-11 shrink-0 items-center rounded-[4px] text-[15px] leading-snug font-semibold text-court-2 underline underline-offset-2"
        >
          {finder.clear}
        </a>
      </div>
      {rows.length > 0 ? (
        <ul className="m-0 mt-3 grid list-none gap-3.5 p-0">
          {rows.map((row) => (
            <li key={row.id} className="min-w-0">
              <CourtRow row={row} />
            </li>
          ))}
        </ul>
      ) : (
        <div
          data-finder-empty=""
          className="mt-3 rounded-card border border-dashed border-muted/40 px-6 py-10 text-center at-sm:px-4"
        >
          <p className="m-0 text-base leading-snug font-bold text-ink">{finder.emptyTitle}</p>
          <p className="m-0 mt-2 text-base leading-snug text-muted">{finder.emptyBody}</p>
          <Button variant="court" href={CLEAR_HREF} data-finder-clear="" className="mt-5">
            {finder.clear}
          </Button>
        </div>
      )}
    </div>
  );
}
