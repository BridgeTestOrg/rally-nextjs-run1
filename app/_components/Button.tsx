import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
} from "react";

export type ButtonVariant = "ball" | "ghost" | "court";

const BASE =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-pill px-6 py-2 text-center font-sans text-base font-bold leading-tight no-underline transition-[background-color,color]";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  ball: "bg-ball text-ball-ink hover:bg-[#c6e64a]",
  ghost:
    "border-2 border-white bg-transparent text-white hover:bg-white/10",
  court: "bg-court text-white hover:bg-court-2",
};

const PENDING = "cursor-not-allowed opacity-80";

type CommonProps = {
  variant: ButtonVariant;
  /** Visible label. While `loading`, pass the pending label (e.g. "Joining…"). */
  children: ReactNode;
  loading?: boolean;
  className?: string;
};

type LinkButtonProps = CommonProps & {
  href: string;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "children" | "className">;

type NativeButtonProps = CommonProps & {
  href?: undefined;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className">;

export type ButtonProps = LinkButtonProps | NativeButtonProps;

const OWN_PROPS = ["variant", "children", "loading", "className"] as const;

/** The caller's props minus the ones Button consumes itself. */
function withoutOwnProps<T extends CommonProps>(
  props: T,
): Omit<T, (typeof OWN_PROPS)[number]> {
  const rest: Partial<T> = { ...props };
  for (const key of OWN_PROPS) delete rest[key];
  return rest as Omit<T, (typeof OWN_PROPS)[number]>;
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      data-spinner=""
      className="rally-spinner inline-block size-4 shrink-0 rounded-full border-2 border-current border-r-transparent"
    />
  );
}

/**
 * A pill button. With `href` it renders a link; otherwise a native `<button>`
 * (default `type="button"`). With `loading` it is disabled and busy and shows
 * a spinner next to the caller's label. A loading link drops its `href`, so it
 * cannot navigate and leaves the tab order, without needing a client handler.
 */
export function Button(props: ButtonProps) {
  const { variant, children, loading = false, className = "" } = props;
  const classes = `${BASE} ${VARIANT_CLASSES[variant]} ${loading ? PENDING : ""} ${className}`;

  if (props.href !== undefined) {
    const { href, ...rest } = withoutOwnProps(props);
    if (loading) {
      // A pending link ignores clicks: no href and no caller click handler.
      const { onClick: _ignored, ...pendingRest } = rest;
      void _ignored;
      return (
        <a
          {...pendingRest}
          role="link"
          aria-disabled="true"
          aria-busy="true"
          className={classes}
        >
          <Spinner />
          <span>{children}</span>
        </a>
      );
    }
    return (
      <a {...rest} href={href} className={classes}>
        {children}
      </a>
    );
  }

  const { type = "button", disabled, ...rest } = withoutOwnProps(props);
  return (
    <button
      {...rest}
      type={type}
      disabled={loading || disabled}
      aria-busy={loading ? "true" : undefined}
      className={classes}
    >
      {loading ? <Spinner /> : null}
      <span>{children}</span>
    </button>
  );
}
