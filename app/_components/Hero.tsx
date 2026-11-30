import { content } from "@/lib/content";
import { Button } from "./Button";
import { CourtArt } from "./CourtArt";
import { HeroCard } from "./HeroCard";

/** The court-green hero. Synchronous server component; only HeroCard is client-side. */
export function Hero() {
  const { hero } = content;
  return (
    <section aria-labelledby="hero-heading" className="bg-court text-white">
      <div className="rally-container grid grid-cols-[minmax(0,1fr)_minmax(0,452px)] items-center gap-16 pt-14 pb-[72px] at-lg:gap-10 at-md:grid-cols-1 at-md:gap-8 at-md:pt-8 at-md:pb-14">
        <div className="min-w-0">
          <p className="m-0 text-[13px] font-bold uppercase leading-snug tracking-[0.08em] text-ball">
            {hero.eyebrow}
          </p>
          <h1
            id="hero-heading"
            className="m-0 mt-4 font-display text-[clamp(40px,5vw+12px,76px)] font-extrabold leading-[1.02] tracking-[-0.025em] text-white"
          >
            {hero.headline}{" "}
            <span className="text-ball">{hero.headlineAccent}</span>
          </h1>
          <p className="m-0 mt-5 max-w-[580px] text-lg leading-[1.55] text-on-court">
            {hero.lead}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button variant="ball" href="#waitlist">
              {hero.primaryCta}
            </Button>
            <Button variant="ghost" href="#live">
              {hero.secondaryCta}
            </Button>
          </div>
        </div>
        <CourtArt label={hero.courtArtLabel}>
          <HeroCard card={hero.card} />
        </CourtArt>
      </div>
    </section>
  );
}
