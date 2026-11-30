import { content } from "@/lib/content";
import { SectionHeading } from "./SectionHeading";

/** Three numbered step cards on the ground band; stacks at ≤768px (comp 12). */
export function HowItWorks() {
  const { how } = content;
  return (
    <section id="how" aria-labelledby="how-heading" className="rally-section bg-ground">
      <div className="rally-container">
        <SectionHeading id="how-heading" eyebrow={how.eyebrow} heading={how.heading} />
        <ol className="m-0 mt-7 grid list-none grid-cols-3 gap-5 p-0 at-md:grid-cols-1 at-md:gap-4">
          {how.steps.map((step, index) => (
            <li
              key={step.title}
              className="rounded-card border border-line bg-paper p-6"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-10 items-center justify-center rounded-full bg-ball font-display text-base font-extrabold text-ball-ink"
              >
                {index + 1}
              </span>
              <h3 className="m-0 mt-4 font-display text-xl font-semibold leading-tight text-ink">
                {step.title}
              </h3>
              <p className="m-0 mt-2 text-base leading-[1.55] text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
