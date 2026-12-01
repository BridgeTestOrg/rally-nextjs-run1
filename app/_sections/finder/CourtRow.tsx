import { Badge } from "@/app/_components/Badge";
import { content, fill } from "@/lib/content";
import type { CourtRow as CourtRowData } from "@/lib/courts";
import { time } from "@/lib/format";

type CourtRowProps = {
  row: CourtRowData;
};

/** "Highlands Ranch, CO · 4 courts · lights · free parking". */
export function courtMeta(row: CourtRowData): string {
  const { finder } = content;
  return (
    fill(finder.meta, { city: row.city, state: row.state, courts: row.courts }) +
    (row.lights ? finder.metaLights : "") +
    (row.parking ? finder.metaParking : "")
  );
}

/**
 * One finder result (styles.md "Court row"): name, meta, status, a badge on
 * the right and one chip per open slot in the court's own time zone. A
 * closed row is grey, carries the Closed badge and the status `queryCourts`
 * gave it, and has no chips. Nothing here recomputes scheduling.
 */
export function CourtRow({ row }: CourtRowProps) {
  const { finder } = content;
  const closed = row.closed;
  return (
    <article
      aria-labelledby={`court-${row.id}`}
      data-court-id={row.id}
      data-closed={closed ? "" : undefined}
      className={`min-w-0 rounded-card border border-line px-[18px] py-4 ${closed ? "bg-ground" : "bg-paper"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`court-${row.id}`} className="m-0 text-lg leading-snug font-semibold text-ink">
            {row.name}
          </h3>
          <p className="m-0 mt-0.5 text-[15px] leading-snug text-muted">{courtMeta(row)}</p>
          <p
            className={`m-0 mt-1 text-[15px] leading-snug font-semibold ${closed ? "text-badge-grey-text" : "text-court-2"}`}
          >
            {row.statusText}
          </p>
        </div>
        {closed ? (
          <Badge variant="closed" className="mt-0.5 shrink-0">
            {finder.closedBadge}
          </Badge>
        ) : (
          <Badge variant="open" className="mt-0.5 shrink-0">
            {fill(finder.openCount, { count: row.slots.length })}
          </Badge>
        )}
      </div>
      {!closed && row.slots.length > 0 ? (
        <ul className="m-0 mt-2.5 flex list-none flex-wrap gap-2 p-0">
          {row.slots.map((slot) => (
            <li
              key={slot.at}
              className="inline-flex min-h-9 items-center rounded-input border border-line bg-ground px-3 text-[15px] leading-none font-semibold text-ink"
            >
              {time(new Date(slot.at), row.timeZone)}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
