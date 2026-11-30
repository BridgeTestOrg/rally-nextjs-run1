type SectionHeadingProps = {
  eyebrow: string;
  heading: string;
  /** Put on the `h2` so the parent section can use `aria-labelledby`. */
  id: string;
  /** `light` for light bands (court-2 eyebrow), `dark` for the court band (ball eyebrow). */
  tone?: "light" | "dark";
};

/** Eyebrow plus section `h2`. Contains no copy: callers pass it from `content`. */
export function SectionHeading({
  eyebrow,
  heading,
  id,
  tone = "light",
}: SectionHeadingProps) {
  const dark = tone === "dark";
  return (
    <div>
      <p
        className={`m-0 text-[13px] font-bold uppercase leading-snug tracking-[0.08em] ${dark ? "text-ball" : "text-court-2"}`}
      >
        {eyebrow}
      </p>
      <h2
        id={id}
        className={`m-0 mt-2 font-display text-[clamp(28px,2.2vw+18px,40px)] font-extrabold leading-[1.1] tracking-[-0.01em] ${dark ? "text-white" : "text-ink"}`}
      >
        {heading}
      </h2>
    </div>
  );
}
