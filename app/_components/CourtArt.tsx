import type { ReactNode } from "react";
// Plain CSS with a component prefix: next.config.ts routes every *.css file
// through the Tailwind loader as global CSS, so CSS Modules are not used here.
import "./CourtArt.css";

type CourtArtProps = {
  /** Accessible name for the drawing (`content.hero.courtArtLabel`). */
  label: string;
  /** The hero card, rendered over the drawing but outside its `role="img"`. */
  children?: ReactNode;
};

/**
 * A pickleball court from above, drawn with markup and CSS (no image file).
 * Only the drawing layer is `role="img"`; the card is its sibling so its text
 * stays exposed to assistive technology.
 */
export function CourtArt({ label, children }: CourtArtProps) {
  return (
    <div className="court-art">
      <div className="court-art__spacer" aria-hidden="true" />
      <div role="img" aria-label={label} className="court-art__drawing">
        <span className="court-art__centre court-art__centre--top" />
        <span className="court-art__kitchen court-art__kitchen--top" />
        <span className="court-art__net" />
        <span className="court-art__kitchen court-art__kitchen--bottom" />
        <span className="court-art__centre court-art__centre--bottom" />
        <span className="court-art__ball" />
      </div>
      {children ? <div className="court-art__card">{children}</div> : null}
    </div>
  );
}
