import type { ReactNode } from "react";
import styles from "./CourtArt.module.css";

type CourtArtProps = {
  /** Accessible name for the drawing (`content.hero.courtArtLabel`). */
  label: string;
  /** The hero card, rendered over the drawing but outside its `role="img"`. */
  children?: ReactNode;
};

/**
 * A pickleball court from above, drawn with markup and CSS (no image file).
 * Only the drawing layer is `role="img"`; the card is its sibling so its text
 * stays exposed to assistive technology.
 */
export function CourtArt({ label, children }: CourtArtProps) {
  return (
    <div className={styles.wrapper}>
      <div className={styles.spacer} aria-hidden="true" />
      <div role="img" aria-label={label} className={styles.court}>
        <span className={`${styles.centre} ${styles.centreTop}`} />
        <span className={`${styles.kitchen} ${styles.kitchenTop}`} />
        <span className={styles.net} />
        <span className={`${styles.kitchen} ${styles.kitchenBottom}`} />
        <span className={`${styles.centre} ${styles.centreBottom}`} />
        <span className={styles.ball} />
      </div>
      {children ? <div className={styles.card}>{children}</div> : null}
    </div>
  );
}
