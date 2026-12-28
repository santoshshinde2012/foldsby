export const BRAND = {
  /** Twinlight violet — the mark's back capsule. */
  violet: "#7B6CFF",
  /** Twinlight coral — the mark's front capsule. */
  coral: "#FF7A59",
  /** Deep coral — the tail of the logo's sweep on light. */
  deepCoral: "#E85D3C",
  /** Cream — the mark's slit. */
  cream: "#FFF8F3",
} as const;

/** The logo tile's ground — the graphite every rendered brand asset (the
 *  favicon, the PWA and store icons, the extension's toolbar icons) is drawn
 *  on. Kept as its own primitive so retuning the interface ramp never
 *  silently disagrees with icons that are rasterised once and shipped. */
export const LOGO_TILE = {
  ground: "#18181B",
} as const;

/** Twinlight warm graphite — the neutral ramp every surface, line and text
 *  colour is drawn from. The hue of the brand's ink (#1A1210) carried through
 *  every step, so a canvas, a hairline and a muted label all sit in the same
 *  warm family as the logo instead of Tailwind's blue-leaning zinc. Contrast
 *  figures are measured against the role each step plays (semantic.ts). */
export const INK = {
  white: "#FFFFFF",
  /** Dark primary text — ≥12:1 on every dark ground, including hover. */
  25: "#F4F7FB",
  /** The light canvas — the brand's cream, exactly. */
  50: "#FAFAFA",
  /** The light raised step, the light tint and the light rail. */
  100: "#F5F5F5",
  200: "#E5E5E5",
  300: "#D4D4D4",
  /** Dark secondary text — ≥7:1 on every dark ground, including hover. */
  350: "#C5CEDA",
  400: "#A3A3A3",
  /** Dark captions and placeholders — ≥4.5:1 on every dark ground. */
  425: "#A8B2C1",
  /** In-between: dark `faint` — 4.99:1 on the dark raised step, 5.89:1 on the dark canvas. */
  450: "#8F8F8F",
  /** In-between: light `faint` — 5.13:1 on the light raised step, 5.35:1 on the canvas. */
  550: "#6A6A6A",
  /** Light captions and placeholders — ≥4.5:1 on canvas, sidebar, and chips. */
  575: "#5A6575",
  600: "#525252",
  /** Light secondary text — ≥7:1 on canvas, sidebar, and chips. */
  625: "#3A4556",
  700: "#404040",

  750: "#333333",
  800: "#2A2A2A",
  /** In-between: the dark raised step. */
  850: "#222222",
  /** In-between: the dark card and panel surface. */
  875: "#1A1A1A",
  /** The brand's ink: light-theme text, the logo tile, and the dark canvas. */
  900: "#0A0A0A",
  /** Light primary text — ≥12:1 on canvas, sidebar, and chips. */
  910: "#0F1115",

  925: "#141414",
  /** The deepest step — scrims behind a dialog. */
  950: "#050505",
  black: "#000000",
} as const;

/** Twinlight stone — the GROUNDS: every page, card, rail, field, hairline,
 *  overlay and scrim in both themes. A near-neutral graphite with a breath of
 *  warmth (OKLCH hue ~80, chroma at most 0.006), so a surface sits with the
 *  logo's cream and coral without the red-brown cast the ink ramp carried
 *  into large areas (chroma 0.014–0.023 at hue 35–55 read as muddy). TEXT
 *  stays on INK, the brand's ink; only the grounds moved here.
 *
 *  Light: a soft off-white page (50), white cards, a raised step (100) and
 *  gentle hairlines (200/300). Dark: layered near-blacks, canvas 925 → rail
 *  900 → card 875 → raised 850 → tint 800, each a clear but quiet step lighter
 *  (OKLCH lightness 0.178 / 0.201 / 0.222 / 0.256 / 0.288). */
export const STONE = {
  /** The light canvas and card surface. */
  50: "#FFFFFF",
  /** The light sidebar and panel. */
  100: "#F7F8FA",
  /** Light chips, secondary buttons, and quiet fills. */
  150: "#EEF1F6",
  /** Light hover and active control fill. */
  175: "#E4E9F1",
  /** Light hairline. */
  200: "#E2E6ED",
  /** Light strong hairline. */
  300: "#C5CDD8",
  /** Dark strong hairline. */
  650: "#3E4858",
  700: "#3F3F3F",
  /** Dark hairline. */
  750: "#2E3440",
  /** Dark hover, active control, and icon tile. */
  800: "#262B36",
  /** Dark sidebar and panel. */
  850: "#161920",
  /** Dark card, input, chip, and overlay surface. */
  875: "#1E222B",

  900: "#121212",
  /** The dark canvas. */
  925: "#0F1115",
  /** Scrims behind a dialog, in both themes. */
  950: "#050505",
  /** Hairlines, washes and drops on LIGHT, always at an alpha — a neutral
   *  near-black, so a 6% rule on off-white stays grey, not brown. */
  shade: "#0A0A0A",
} as const;

/** Violet steps — the accent, deepened for a light ground and lifted for a
 *  dark one. The mark's own violet is BRAND.violet. */
export const VIOLET = {
  50: "#F1EFFE",
  200: "#B8AEFF",
  /** The logo sweep's start on dark. */
  300: "#9B8CFF",
  400: "#8F82FF",
  600: "#5A48D6",
  700: "#4A37BE",
  950: "#211D38",
} as const;

/** Coral steps — the mark's front capsule. Since the button system moved the
 *  primary action onto the brand coral (semantic `cta`), coral is also the one
 *  CTA and the text-link colour; it is still never a status. */
export const CORAL = {
  /** The faint coral wash behind a chosen segment on light; deep coral (700)
   *  reads on it at 5.17:1. */
  50: "#FFF1EC",
  /** The logo sweep's tail on dark; the mark's refraction; the dark primary's
   *  hover and the dark link's hover. */
  300: "#FF9B82",
  400: "#FC8E72",
  600: "#DD5230",
  /** In-between: deep coral darkened until it reads as TEXT on white — the
   *  light theme's link (5.70:1 on `surface`, 5.19:1 on `raised`). BRAND's
   *  deep coral is 3.46:1 on white, under AA for body text. */
  700: "#B93A1B",
  /** In-between: the light link, hovered (a visible step darker). */
  800: "#9A3015",
  /** The warm wash behind a chosen segment on graphite. */
  950: "#3D2A26",
  /** Accent text on the dark segment wash. */
  200: "#FFD0C2",
} as const;

/**
 * The brand's text-link colour, by theme — named, so no reader has to know
 * which coral step is the link. Deep coral is the brand's link colour: the
 * exact `#E85D3C` on dark (5.11:1), and on light the AA step of the same hue,
 * `#B93A1B` (5.70:1 on white), because `#E85D3C` is 3.46:1 there. Semantic
 * `link` / `linkHover` read these; docs/explanation/design/color.md explains.
 */
export const BRAND_LINK = {
  /** Deep coral for AA text on light — #B93A1B. */
  light: CORAL[700],
  lightHover: CORAL[800],
  /** The brand's deep coral, exactly — #E85D3C. */
  dark: BRAND.deepCoral,
  darkHover: CORAL[300],
} as const;

/** Status ramps — emerald (success), amber (warn), red (danger). */
export const EMERALD = {
  50: "#ECFDF5",
  300: "#6EE7B7",
  400: "#34D399",
  600: "#059669",
  800: "#065F46",
  /** In-between: the deep success tint on graphite. */
  950: "#052E24",
} as const;

export const AMBER = {
  50: "#FFFBEB",
  300: "#FCD34D",
  400: "#FBBF24",
  600: "#D97706",
  700: "#B45309",
  800: "#92400E",
  /** In-between: the deep warn tint on graphite. */
  950: "#2A1F06",
} as const;

export const RED = {
  50: "#FEF2F2",
  200: "#FECACA",
  300: "#FCA5A5",
  400: "#F87171",
  700: "#B91C1C",
  800: "#991B1B",
  /** In-between: the deep danger tint on graphite. */
  925: "#2A1215",
  950: "#450A0A",
} as const;

/** Chart-only hues, after the logo's two. */
export const TEAL = { 400: "#2DD4BF", 600: "#0D9488" } as const;

export const SKY = { 400: "#38BDF8", 600: "#0284C7" } as const;

export const SLATE = { 400: "#94A3B8", 500: "#64748B" } as const;
