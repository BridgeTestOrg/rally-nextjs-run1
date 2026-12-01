import Image from "next/image";
import { content } from "@/lib/content";
import unavailableIcon from "./conditions-unavailable.svg";
import { styles } from "./styles";

/**
 * Shown instead of the cards when no city has conditions (comp 07): a short
 * dashed white box with the decorative crossed-out cloud, the bold title and
 * one body line. It does not keep the card grid's height.
 */
export function Notice() {
  const { live } = content;
  return (
    <div className={styles.notice} data-live-notice="">
      <Image
        className={styles.noticeIcon}
        src={unavailableIcon}
        alt=""
        width={28}
        height={28}
        unoptimized
      />
      <div className={styles.noticeText}>
        <p className={styles.noticeTitle}>{live.allUnavailableTitle}</p>
        <p className={styles.noticeBody}>{live.allUnavailableBody}</p>
      </div>
    </div>
  );
}
