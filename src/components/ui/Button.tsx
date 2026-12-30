import type { ButtonHTMLAttributes, JSX, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export type ButtonSize = "sm" | "md";

export const BUTTON_BASE =
  "inline-flex appearance-none items-center justify-center whitespace-nowrap font-medium select-none " +
  // `filter` is in the list for the press (`active:brightness-95`); the hover
  // of a filled variant is a background colour, which is also in the list.
  "transition-[transform,box-shadow,background-color,border-color,color,filter] duration-150 " +
  "motion-safe:enabled:active:scale-[0.98] motion-reduce:transition-none " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " +
  "disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 disabled:shadow-none";

/** The two size steps. `md` is the default; `sm` is for dense rows and toolbars. */
export const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 rounded-lg px-3 text-caption",
  md: "h-10 gap-2 rounded-lg px-4 text-body",
};

export const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "shadow-sm bg-brand-cta text-cta-ink enabled:hover:bg-cta-hover enabled:active:brightness-95",
  // Resting label is full `text-ink`. The Options copy rested at `text-muted`
  // and only reached ink on hover, which reads as a disabled button until you
  // point at it.
  secondary:
    "border border-line bg-chip shadow-sm text-ink enabled:hover:bg-control enabled:hover:border-line-strong",
  ghost: "text-faint enabled:hover:bg-control enabled:hover:text-ink",
  // The shipping destructive treatment, taken from `.iw-btn-danger`: red at
  // rest. This variant had no call sites at all and carried a neutral-at-rest
  // model that contradicted every Delete button the product actually shows, so
  // the one users see is the one that won.
  danger: "border border-danger/40 bg-chip text-danger-ink enabled:hover:bg-danger-soft",
};

// (`BUTTON_GLOW` was here: a coloured glow shadow under each filled
// variant. The theme is flat — a filled button is its fill and nothing casts
// coloured light — so the map is gone, and with it the utilities it named.)

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  fullWidth?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  leadingIcon,
  trailingIcon,
  fullWidth,
  className = "",
  children,
  ...rest
}: ButtonProps): JSX.Element {
  return (
    <button
      className={`${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${
        fullWidth ? "w-full" : ""
      } ${className}`}
      {...rest}
    >
      {leadingIcon}
      {children}
      {trailingIcon}
    </button>
  );
}

// Square counterparts of BUTTON_SIZES — same height and radius, no horizontal
// padding, so an icon button lines up with a labelled one in the same row.
const ICON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 w-8 rounded-lg",
  md: "h-10 w-10 rounded-lg",
};

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Required — icon buttons must be labelled for screen readers. */
  "aria-label": string;
}

export function IconButton({
  variant = "ghost",
  size = "md",
  className = "",
  children,
  ...rest
}: IconButtonProps): JSX.Element {
  return (
    <button
      className={`${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${ICON_SIZES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
