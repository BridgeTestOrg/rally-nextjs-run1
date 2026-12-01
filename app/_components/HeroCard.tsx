"use client";

import { useSyncExternalStore } from "react";
import type { Content } from "@/lib/content";
import { Badge } from "./Badge";
import "./HeroCard.css";

type Card = Content["hero"]["card"];
type ZoneKey = keyof Card["byTimeZone"];

// The browser time zone does not change during a visit: nothing to subscribe to.
function subscribe(): () => void {
  return () => {};
}

function getSnapshot(): string | null {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Server render and hydration both use this, so both show the default card.
function getServerSnapshot(): string | null {
  return null;
}

function isZoneKey(card: Card, zone: string | null): zone is ZoneKey {
  return zone !== null && Object.prototype.hasOwnProperty.call(card.byTimeZone, zone);
}

type Variant = { key: string; badge: string; name: string; line: string };

/**
 * The hero's city card. Renders `card.default` on the server and during
 * hydration, then swaps to the visitor's city ("Near you") when the browser
 * time zone is one of `card.byTimeZone`. Every variant is laid out in the
 * same grid cell (inactive ones invisible and hidden from assistive tech), so
 * the card's height is the tallest variant's and the swap shifts nothing.
 */
export function HeroCard({ card }: { card: Card }) {
  const zone = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const activeKey = isZoneKey(card, zone) ? zone : "default";

  const variants: Variant[] = [
    { key: "default", ...card.default },
    ...(Object.keys(card.byTimeZone) as ZoneKey[]).map((key) => ({
      key,
      badge: card.nearYouBadge,
      ...card.byTimeZone[key],
    })),
  ];

  return (
    <div className="hero-card" data-active={activeKey}>
      {variants.map((variant) => {
        const active = variant.key === activeKey;
        return (
          <div
            key={variant.key}
            className={active ? "hero-card__state" : "hero-card__state hero-card__state--inactive"}
            aria-hidden={active ? undefined : true}
          >
            <Badge variant="open" className="hero-card__badge">
              {variant.badge}
            </Badge>
            <div className="hero-card__text">
              <p className="hero-card__name">{variant.name}</p>
              <p className="hero-card__line">{variant.line}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
