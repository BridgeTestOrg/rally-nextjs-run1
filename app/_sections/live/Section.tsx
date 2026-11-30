import { SectionHeading } from "@/app/_components/SectionHeading";
import { content } from "@/lib/content";

/**
 * Foundation shell for the Live section: heading only, so `#live` always
 * lands. The Live ticket replaces this folder with the deferred live region.
 */
export function LiveSection() {
  const { live } = content;
  return (
    <section id="live" aria-labelledby="live-heading" className="rally-section bg-ground">
      <div className="rally-container">
        <SectionHeading id="live-heading" eyebrow={live.eyebrow} heading={live.heading} />
      </div>
    </section>
  );
}
