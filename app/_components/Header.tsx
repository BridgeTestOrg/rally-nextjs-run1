import Image from "next/image";
import { content } from "@/lib/content";
import { Button } from "./Button";

/** Court-green header: wordmark, anchor nav (hidden at ≤768px) and the waitlist CTA. */
export function Header() {
  const { site, header } = content;
  return (
    <header className="bg-court text-white">
      <div className="rally-container flex items-center justify-between gap-4 py-3">
        <div className="inline-flex items-center gap-2 font-display text-[26px] font-extrabold leading-none tracking-[-0.02em] text-white">
          <Image src="/logo.svg" alt="" width={30} height={30} priority />
          <span>{site.name}</span>
        </div>
        <nav aria-label={header.navLabel} className="flex items-center gap-4">
          <ul className="m-0 flex list-none items-center gap-1 p-0 at-md:hidden">
            {header.nav.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="inline-flex min-h-11 items-center rounded-input px-3 text-base font-semibold text-on-court-strong no-underline hover:text-white hover:underline"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <Button variant="ball" href="#waitlist">
            {header.cta}
          </Button>
        </nav>
      </div>
    </header>
  );
}
