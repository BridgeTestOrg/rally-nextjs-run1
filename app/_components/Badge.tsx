import type { ReactNode } from "react";

export type BadgeVariant =
  | "playable"
  | "breezy"
  | "not_today"
  | "open"
  | "closed"
  | "success"
  | "duplicate";

const GREEN = "bg-badge-green-bg text-badge-green-text";
const AMBER = "bg-badge-amber-bg text-badge-amber-text";
const GREY = "bg-badge-grey-bg text-badge-grey-text";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  playable: GREEN,
  open: GREEN,
  success: GREEN,
  breezy: AMBER,
  duplicate: AMBER,
  not_today: GREY,
  closed: GREY,
};

type BadgeProps = {
  variant: BadgeVariant;
  children: ReactNode;
  className?: string;
};

/** A pill-shaped status badge. Contains no copy: callers pass it from `content`. */
export function Badge({ variant, children, className = "" }: BadgeProps) {
  return (
    <span
      data-variant={variant}
      className={`inline-flex items-center whitespace-nowrap rounded-pill px-2.5 py-1 text-[13px] font-semibold leading-none ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
