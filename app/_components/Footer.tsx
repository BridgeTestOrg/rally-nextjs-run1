import { content } from "@/lib/content";

const LINK =
  "inline-flex min-h-11 items-center text-on-court-strong underline underline-offset-2 hover:text-white";

/** Dark footer band: legal line, FAQ link and contact email (comp 18). */
export function Footer() {
  const { footer } = content;
  return (
    <footer className="bg-ink text-on-court">
      <div className="rally-container flex items-center justify-between gap-x-6 gap-y-2 py-5 text-sm at-md:flex-col at-md:items-start">
        <p className="m-0">{footer.legal}</p>
        <p className="m-0 flex flex-wrap items-center gap-2">
          <a href="#faq" className={LINK}>
            {footer.faq}
          </a>
          <span aria-hidden="true" className="before:content-['\00B7']" />
          <a href={`mailto:${footer.email}`} className={LINK}>
            {footer.email}
          </a>
        </p>
      </div>
    </footer>
  );
}
