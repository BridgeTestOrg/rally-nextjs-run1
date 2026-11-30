import { Faq } from "@/app/_components/Faq";
import { Footer } from "@/app/_components/Footer";
import { Header } from "@/app/_components/Header";
import { Hero } from "@/app/_components/Hero";
import { HowItWorks } from "@/app/_components/HowItWorks";
import { FinderSection } from "@/app/_sections/finder/Section";
import { LiveSection } from "@/app/_sections/live/Section";
import { WaitlistSection } from "@/app/_sections/waitlist/Section";

/**
 * The Rally page frame. Synchronous: it awaits nothing and reads no
 * request-time value (clock, weather, DB, searchParams). The unresolved
 * `searchParams` promise is handed straight to the finder.
 */
export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <LiveSection />
        <FinderSection searchParams={searchParams} />
        <HowItWorks />
        <WaitlistSection />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
