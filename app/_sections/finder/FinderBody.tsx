import { connection } from "next/server";
import { now } from "@/lib/clock";
import { queryCourts } from "@/lib/courts";
import { parseFilters } from "@/lib/filters";
import { FilterForm } from "./FilterForm";
import { Results } from "./Results";

type SearchParams = Record<string, string | string[] | undefined>;

type FinderBodyProps = {
  searchParams: Promise<SearchParams>;
};

/**
 * The request's query string, rebuilt from the resolved record. It is only
 * an identity for `FilterForm` to recognise which navigation committed; it
 * never selects copy or court data (only `parseFilters` output does that).
 */
function queryOf(params: SearchParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) query.append(key, v);
  }
  return query.toString();
}

/**
 * The request-time half of the finder, rendered inside the section's
 * Suspense boundary. It reads the URL, then the clock (through `now()` only,
 * after `connection()`), and renders the form and the results side by side
 * as the two cells of the section's grid. An unexpected data failure is not
 * caught here: it propagates to the app's error handling rather than
 * rendering as an empty list.
 */
export async function FinderBody({ searchParams }: FinderBodyProps) {
  const params = await searchParams;
  await connection();
  const filters = parseFilters(params);
  const { rows, count } = queryCourts(filters, now());
  return (
    <>
      <FilterForm filters={filters} query={queryOf(params)} />
      <Results rows={rows} count={count} day={filters.day} filters={filters} />
    </>
  );
}
