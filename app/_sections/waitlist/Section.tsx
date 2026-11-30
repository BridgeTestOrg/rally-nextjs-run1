import { SectionHeading } from "@/app/_components/SectionHeading";
import { content } from "@/lib/content";
import { WaitlistForm, type WaitlistFormCopy } from "./WaitlistForm";

function Check() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 22 22"
      className="mt-px size-[22px] shrink-0"
    >
      <circle cx="11" cy="11" r="11" className="fill-ball" />
      <path
        d="M6.5 11.5l3 3 6-6.5"
        fill="none"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-court"
      />
    </svg>
  );
}

/**
 * The waitlist band (comps 01, 13–17): the introduction and perks beside the
 * form card, stacked at 768px and below.
 *
 * A synchronous Server Component that reads no request-time value (no DB,
 * clock, environment or URL), so it prerenders. The server action is the
 * waitlist's only request-time entry point.
 */
export function WaitlistSection() {
  const { waitlist } = content;
  const copy: WaitlistFormCopy = {
    fields: waitlist.fields,
    submit: waitlist.submit,
    submitting: waitlist.submitting,
    fine: waitlist.fine,
    success: waitlist.success,
    duplicate: waitlist.duplicate,
  };
  const cities = Object.entries(waitlist.cities).map(([value, label]) => ({ value, label }));
  const levels = Object.entries(waitlist.levels).map(([value, label]) => ({ value, label }));

  return (
    <section id="waitlist" aria-labelledby="waitlist-heading" className="rally-section bg-court">
      <div className="rally-container grid grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)] items-start gap-16 at-lg:gap-10 at-md:grid-cols-1 at-md:gap-8">
        <div className="min-w-0 pt-1">
          <SectionHeading
            id="waitlist-heading"
            tone="dark"
            eyebrow={waitlist.eyebrow}
            heading={waitlist.heading}
          />
          <p className="m-0 mt-3 text-lg leading-[1.55] text-on-court">{waitlist.lead}</p>
          <ul className="m-0 mt-6 grid list-none gap-3 p-0">
            {waitlist.perks.map((perk) => (
              <li key={perk} className="flex items-start gap-3 font-semibold leading-snug text-white">
                <Check />
                <span className="min-w-0">{perk}</span>
              </li>
            ))}
          </ul>
        </div>
        <WaitlistForm copy={copy} cities={cities} levels={levels} />
      </div>
    </section>
  );
}
