import { content } from "@/lib/content";
import { styles } from "./styles";

const CARD_KEYS = ["first", "second", "third"] as const;
const STAT_KEYS = ["temp", "wind", "rain"] as const;

function Bone({ className }: { className: string }) {
  return <span className={`${styles.bone} ${className}`} data-live-shimmer="" />;
}

/**
 * The Suspense fallback (comp 05): three placeholder cards in the same grid,
 * box and fixed height as the real cards, then the loading line in the
 * stamp's position. Only the grid is `aria-busy`; the loading line sits
 * outside it so the surrounding polite live region can announce it.
 */
export function LiveSkeleton() {
  return (
    <div data-live-state="loading">
      <ul className={styles.grid} aria-busy="true">
        {CARD_KEYS.map((key) => (
          <li key={key} className={styles.card} aria-hidden="true">
            <Bone className={styles.boneCity} />
            <Bone className={styles.boneTime} />
            <Bone className={styles.boneBadge} />
            <hr className={styles.divider} />
            <span className={styles.stats}>
              {STAT_KEYS.map((stat) => (
                <span key={stat} className={styles.stat}>
                  <Bone className={styles.boneLabel} />
                  <Bone className={styles.boneValue} />
                </span>
              ))}
            </span>
            <Bone className={styles.boneNext} />
          </li>
        ))}
      </ul>
      <p className={styles.stamp}>{content.live.stampLoading}</p>
    </div>
  );
}
