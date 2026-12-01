import { connection } from "next/server";
import { now } from "@/lib/clock";
import { getConditions, type ConditionsEntry } from "@/lib/conditions";
import { LiveCard } from "./LiveCard";
import { Notice } from "./Notice";
import { styles } from "./styles";
import { stampText } from "./stamp";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "NonError";
}

/**
 * The request-time body of the Live section, streamed behind its Suspense
 * boundary. It reads the clock once (after `connection()`, so nothing here
 * runs at build time) and passes that instant to every card and the stamp.
 *
 * Weather requests, the per-city timeout and success-only caching all live
 * in `lib/conditions.ts`; this component adds no cache, retry or polling.
 */
export async function LiveCards() {
  await connection();
  const instant = now();

  let entries: readonly ConditionsEntry[];
  try {
    entries = await getConditions(instant);
  } catch (error) {
    // getConditions contains weather failures per city and should never
    // reject. If it does, keep the failure inside this boundary: log one
    // fixed event with the error's name only and show the notice.
    console.error("[live] getConditions rejected", { error: errorName(error) });
    entries = [];
  }

  const someAvailable = entries.some((entry) => entry.available);

  return (
    <div data-live-state="ready" aria-busy="false">
      {someAvailable ? (
        <ul className={styles.grid}>
          {entries.map((entry) => (
            <LiveCard key={entry.state} entry={entry} instant={instant} />
          ))}
        </ul>
      ) : (
        <Notice />
      )}
      <p className={styles.stamp}>
        {someAvailable ? <span className={styles.dot} aria-hidden="true" /> : null}
        {stampText(entries, instant)}
      </p>
    </div>
  );
}
