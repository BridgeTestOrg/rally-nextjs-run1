import { SectionHeading } from "@/app/_components/SectionHeading";
import { content } from "@/lib/content";

/**
 * Foundation shell for the waitlist: heading only on the court-green band, so
 * `#waitlist` always lands. The Waitlist ticket replaces this folder.
 */
export function WaitlistSection() {
  const { waitlist } = content;
  return (
    <section id="waitlist" aria-labelledby="waitlist-heading" className="rally-section bg-court">
      <div className="rally-container">
        <SectionHeading
          id="waitlist-heading"
          tone="dark"
          eyebrow={waitlist.eyebrow}
          heading={waitlist.heading}
        />
      </div>
    </section>
  );
}
