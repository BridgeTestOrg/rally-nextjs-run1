import type { ReactElement } from "react";
import { SectionHeading } from "@/app/_components/SectionHeading";
import { content } from "@/lib/content";

export type FinderSectionProps = {
  /** Passed through unresolved from the page; the Finder ticket reads it. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Foundation shell for the court finder: heading only, so `#courts` always
 * lands. It accepts `searchParams` but neither awaits nor reads it.
 */
export const FinderSection: (props: FinderSectionProps) => ReactElement = () => {
  const { finder } = content;
  return (
    <section id="courts" aria-labelledby="courts-heading" className="rally-section bg-paper">
      <div className="rally-container">
        <SectionHeading id="courts-heading" eyebrow={finder.eyebrow} heading={finder.heading} />
      </div>
    </section>
  );
};
