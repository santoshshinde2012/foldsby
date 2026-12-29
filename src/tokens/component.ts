import type { Role, Theme } from "./semantic.ts";

/** A component's parts: `--<prefix>-<part>` → the semantic role it paints. */
export type ComponentTokens = Readonly<Record<string, Role>>;

// Mirror the shared theme inside the closed suggestion card.
export const OVERLAY_SURFACE = {
  canvas: "canvas",
  surface: "glass",
  raised: "raised",
  chip: "chip",
  control: "control",
  ink: "ink",
  muted: "muted",
  faint: "faint",
  line: "line",
  "line-strong": "lineStrong",
  danger: "danger",
  "danger-soft": "dangerSoft",
  "danger-ink": "dangerInk",
  "danger-line": "dangerLine",
  "warn-soft": "warnSoft",
  "warn-ink": "warnInk",
  success: "success",
  "success-soft": "successSoft",
  "success-ink": "successInk",
} as const satisfies ComponentTokens;

// Mirror the shared theme inside the closed suggestion card.
export const OVERLAY_CONTROL = {
  accent: "accent",
  "accent-soft": "accentSoft",
  "accent-text": "accentText",
  cta: "cta",
  "cta-ink": "ctaInk",
  "cta-hover": "ctaHover",
  link: "link",
  "link-hover": "linkHover",
  selected: "selected",
  "selected-ink": "selectedInk",
  "selected-hover": "selectedHover",
  "segment-on": "segmentOn",
  "segment-on-ink": "segmentOnInk",
  tint: "tint",
  "tint-ink": "tintInk",
  logo: "tile",
} as const satisfies ComponentTokens;

/** The overlay's custom-property prefix — the SURFACE, not the product. */
export const OVERLAY_PREFIX = "iw";

/**
 * `--<prefix>-<part>: <value>;` for every part, in the theme given, one per
 * line with `indent` before each line after the first — ready to interpolate
 * into a shadow-DOM sheet's rule.
 */
export function componentVars(
  tokens: ComponentTokens,
  theme: Theme,
  prefix: string = OVERLAY_PREFIX,
  indent = "    ",
): string {
  return Object.entries(tokens)
    .map(([part, role]) => `--${prefix}-${part}: ${theme[role]};`)
    .join(`\n${indent}`);
}
