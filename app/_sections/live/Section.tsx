import { Suspense } from "react";
import { SectionHeading } from "@/app/_components/SectionHeading";
import { content } from "@/lib/content";
import { LiveCards } from "./LiveCards";
import { LiveSkeleton } from "./LiveSkeleton";
import "./live.css";
import { styles } from "./styles";

/**
 * Live conditions (`#live`). Synchronous: the eyebrow and heading are part of
 * the prerendered static shell, and the request-time cards stream in behind
 * one Suspense boundary whose fallback is the same-size skeleton grid. The
 * persistent polite live region announces the loading line and the result.
 */
export function LiveSection() {
  const { live } = content;
  return (
    <section id="live" aria-labelledby="live-heading" className="rally-section bg-ground">
      <div className="rally-container">
        <SectionHeading id="live-heading" eyebrow={live.eyebrow} heading={live.heading} />
        <div className={styles.body} aria-live="polite">
          <Suspense fallback={<LiveSkeleton />}>
            <LiveCards />
          </Suspense>
        </div>
      </div>
    </section>
  );
}
