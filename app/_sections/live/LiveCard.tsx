import { Badge } from "@/app/_components/Badge";
import type { ConditionsEntry } from "@/lib/conditions";
import { content, fill } from "@/lib/content";
import { time } from "@/lib/format";
import type { Verdict } from "@/lib/verdict";
import { styles } from "./styles";
import { nextOpenText } from "./stamp";

export type LiveCardProps = {
  entry: ConditionsEntry;
  /** The render's single `now()` reading, shared with every card and the stamp. */
  instant: Date;
};

type VerdictLabel = keyof typeof content.live.verdicts;

const VERDICT_LABEL: Record<Verdict, VerdictLabel> = {
  playable: "playable",
  breezy: "breezy",
  not_today: "notToday",
};

type Stat = { key: keyof typeof content.live.labels; value: number };

/** The available-weather body: badge, three stats and the next-open line. */
function Weather({
  entry,
  verdict,
  stats,
  instant,
}: LiveCardProps & { verdict: Verdict; stats: Stat[] }) {
  const { live } = content;
  return (
    <>
      <div className={styles.badge}>
        <Badge variant={verdict}>{live.verdicts[VERDICT_LABEL[verdict]]}</Badge>
      </div>
      <hr className={styles.divider} />
      <dl className={styles.stats}>
        {stats.map(({ key, value }) => (
          <div key={key} className={styles.stat}>
            <dt className={styles.statLabel}>{live.labels[key]}</dt>
            <dd className={styles.statValue}>{fill(live.units[key], { value })}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.nextOpen}>
        {nextOpenText(entry.nextOpen, entry.timeZone, instant)}
      </p>
    </>
  );
}

/**
 * One city's card. The local-time line describes the current moment; the
 * badge and stats describe the forecast for the city's next open slot.
 *
 * - no open slot in the coming week: the no-slot wording only;
 * - weather unavailable for a known slot: the comp 06 message and note;
 * - otherwise: badge, stats and the next-open line.
 *
 * Every state uses the shared fixed-height `.card` box.
 */
export function LiveCard({ entry, instant }: LiveCardProps) {
  const { live } = content;
  const { tempF, windMph, rainPct, verdict } = entry;
  const hasWeather =
    entry.available &&
    verdict !== null &&
    tempF !== null &&
    windMph !== null &&
    rainPct !== null;

  let body;
  if (entry.nextOpen === null) {
    body = (
      <>
        <hr className={styles.divider} />
        <p className={styles.unavailableNote}>{live.noOpenSlot}</p>
      </>
    );
  } else if (hasWeather) {
    body = (
      <Weather
        entry={entry}
        instant={instant}
        verdict={verdict}
        stats={[
          { key: "temp", value: tempF },
          { key: "wind", value: windMph },
          { key: "rain", value: rainPct },
        ]}
      />
    );
  } else {
    body = (
      <>
        <hr className={styles.divider} />
        <p className={styles.unavailableTitle}>
          {fill(live.cityUnavailable, { city: entry.city })}
        </p>
        <p className={styles.unavailableNote}>{live.cityUnavailableNote}</p>
      </>
    );
  }

  return (
    <li className={styles.card} data-live-card={entry.state}>
      <h3 className={styles.city}>
        {entry.city}, {entry.state}
      </h3>
      <p className={styles.localTime}>
        {fill(live.localTime, { time: time(instant, entry.timeZone) })}
      </p>
      {body}
    </li>
  );
}
