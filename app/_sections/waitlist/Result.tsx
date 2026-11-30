import { Badge } from "@/app/_components/Badge";
import { Button } from "@/app/_components/Button";
import { fill, type Content } from "@/lib/content";
import type { WaitlistState } from "@/lib/waitlist";

export type ResultState = Extract<WaitlistState, { status: "joined" | "duplicate" }>;

export type ResultCopy = Pick<Content["waitlist"], "success" | "duplicate">;

type ResultProps = {
  state: ResultState;
  copy: ResultCopy;
};

const TITLE =
  "m-0 mt-3 font-display text-[clamp(24px,1vw+18px,28px)] font-semibold leading-[1.2] text-ink [overflow-wrap:anywhere]";
const BODY = "m-0 mt-2 text-base text-muted [overflow-wrap:anywhere]";

/**
 * The success (comp 17) and duplicate (comp 16) panels. Every substituted
 * value is React text, so an email is always escaped. Neither panel takes
 * focus; the parent's live region announces it.
 */
export function WaitlistResult({ state, copy }: ResultProps) {
  if (state.status === "joined") {
    const { success } = copy;
    return (
      <div data-result="joined">
        <Badge variant="success">{success.badge}</Badge>
        <h3 className={TITLE}>
          {fill(success.title, { place: state.place, city: state.cityLabel })}
        </h3>
        <p className={BODY}>{fill(success.body, { email: state.email })}</p>
        <Button variant="court" href="#courts" className="mt-5">
          {success.cta}
        </Button>
      </div>
    );
  }

  const { duplicate } = copy;
  return (
    <div data-result="duplicate">
      <Badge variant="duplicate">{duplicate.badge}</Badge>
      <h3 className={TITLE}>{duplicate.title}</h3>
      <p className={BODY}>
        {fill(duplicate.body, {
          email: state.email,
          city: state.cityLabel,
          date: state.date,
        })}
      </p>
    </div>
  );
}
