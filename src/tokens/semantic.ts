import {
  AMBER,
  BRAND,
  BRAND_LINK,
  CORAL,
  EMERALD,
  INK,
  LOGO_TILE,
  RED,
  SKY,
  SLATE,
  STONE,
  TEAL,
  VIOLET,
} from "./primitives.ts";

export const LIGHT = {
  scrim: STONE[950],
  /**
   * The coral as a ring, a bar, a glyph, a checked control and accent text —
   * the brand's deep coral taken to its AA step (the light link's hue): 5.42:1
   * on the canvas, 5.70:1 on white, 5.19:1 on `raised`. The mark's #FF7A59 is
   * 2.4:1 on cream, under the 3:1 even a ring needs.
   */
  accent: CORAL[700],
  /** The coral as TEXT on a wash, a step deeper: 6.49:1 on `raised`, 6.78:1 on its tint. */
  accentText: CORAL[800],
  /** The faint coral wash behind the current row, a selected card, a badge. */
  accentSoft: CORAL[50],
  /**
   * The chosen segment, chip or pill in a single-choice group — a solid fill,
   * because a tint alone measured 1.1:1 against the track it sits in. Deep
   * coral, so the fill itself is a 3:1 boundary on every light ground (the
   * mark's #FF7A59 is 2.2:1 on the rail), with a white label at 5.70:1.
   */
  selected: CORAL[700],
  selectedInk: INK.white,
  /** A chosen segment that is also hovered. White on it: 7.48:1. */
  selectedHover: CORAL[800],
  /**
   * The chosen item of a SEGMENTED control (the overlay's action bar, a format
   * or theme switch): a soft coral wash with deep-coral text and icon, 5.17:1.
   * The wash alone is faint against the track, so the chosen item also keeps
   * its LABEL and the coral glyph — the state never rests on the fill.
   */
  segmentOn: CORAL[50],
  segmentOnInk: CORAL[700],
  /**
   * The quiet tile behind an icon, an avatar's initials or a step number —
   * neutral, so a page of cards is not a page of coloured squares.
   */
  tint: STONE[150],
  tintInk: INK[910],
  /** Resting fill for chips, tag pills, and secondary buttons. */
  chip: STONE[150],
  /** Hover and pressed fill for controls sitting on canvas, sidebar, or chips. */
  control: STONE[175],
  /**
   * The logo tile's ground: the graphite the rendered brand assets are drawn
   * on (LOGO_TILE), the same in both themes, so the two-colour mark reads on
   * it (violet capsule 4.58:1, coral 6.90:1).
   */
  tile: LOGO_TILE.ground,
  /**
   * The LOGO's sweep — `brandFrom`, `brandTo`, `brandTail`. The mark only (the
   * in-page trigger); see `brandSweep()`. No product surface paints them.
   */
  brandFrom: BRAND.violet,
  brandTail: BRAND.deepCoral,
  brandTo: BRAND.coral,
  canvas: STONE[50],
  /**
   * The primary action — one per surface — in the brand's coral, with an INK
   * label: 6.90:1 on the fill, 5.11:1 on `ctaHover` (the deep coral). White
   * cannot go on it (2.57:1), which is why the label is ink in both themes.
   * The hover is a colour, not a `brightness()` lift, so it reads the same on
   * every surface. It was the logo tile's graphite; the button system
   * (packages/tokens/src/button.ts) moved the one CTA onto the coral so the
   * product's call to action is the brand's; Twinlight then made coral the
   * accent for focus and selection too, leaving violet decorative only.
   */
  cta: BRAND.coral,
  ctaInk: INK[910],
  ctaHover: BRAND.deepCoral,
  /**
   * A text link — deep coral, as the brand asks, darkened on light until it
   * passes AA as body text (5.70:1 on `surface`, 5.19:1 on `raised`); the
   * brand's own #E85D3C is 3.46:1 on white. `linkHover` is a visible step
   * darker (7.48:1). Links also carry an underline, so the colour is never the
   * only cue.
   */
  link: BRAND_LINK.light,
  linkHover: BRAND_LINK.lightHover,
  /**
   * Chart series, categorical: the logo's two colours first, then four hues
   * told apart by hue AND lightness, each at least 3:1 against the canvas
   * (the non-text contrast a plotted mark needs).
   */
  chartViolet: VIOLET[600],
  chartCoral: CORAL[600],
  chartTeal: TEAL[600],
  chartAmber: AMBER[600],
  chartSky: SKY[600],
  chartSlate: SLATE[500],

  danger: RED[800],
  dangerInk: RED[700],
  dangerLine: RED[200],
  dangerSoft: RED[50],
  /** Captions and placeholders: ≥4.5:1 on canvas, sidebar, and chips. */
  faint: INK[575],
  glass: INK.white,
  ink: INK[910],
  line: STONE[200],
  lineStrong: STONE[300],
  markCursor: BRAND.coral,
  markLavender: BRAND.violet,
  markRefract: CORAL[300],
  /** Secondary labels, nav, and metadata: ≥7:1 on canvas, sidebar, and chips. */
  muted: INK[625],
  overlay: INK.white,
  raised: STONE[100],
  shadow: STONE.shade,

  onFill: INK.white,
  /**
   * The colour of a drop that is black on ANY ground — the floating chrome a
   * shadow-DOM surface draws over someone else's page, where the page's own
   * colours are unknown. Always taken at an alpha (`alpha(t.drop, .35)`).
   */
  drop: INK.black,
  success: EMERALD[600],
  successInk: EMERALD[800],
  successSoft: EMERALD[50],
  surface: INK.white,
  warn: AMBER[700],
  warnInk: AMBER[800],
  warnSoft: AMBER[50],
} as const;

export const DARK = {
  scrim: STONE[950],
  /**
   * The coral as a ring, a bar, a small glyph and accent text — a hair
   * lighter than the mark's #FF7A59, which stays on the mark (and the one
   * chosen-chip fill): 8.13:1 on the canvas, 6.90:1 on `raised`. A label on
   * it is ink, never white.
   */
  accent: CORAL[400],
  /** Text in the coral: 7.65:1 on `raised`, 7.39:1 on its tint. */
  accentText: CORAL[300],
  accentSoft: CORAL[950],

  selected: BRAND.coral,
  selectedInk: INK[900],
  /** Hovered, LIGHTER, like the dark primary: ink on it at 8.66:1. */
  selectedHover: CORAL[300],
  /** The chosen segment on graphite: a deep coral wash, coral text at 6.6:1.
   *  Not coral 300 — that is the mark's refraction, and the logo's colours
   *  stay on the logo. */
  segmentOn: CORAL[950],
  segmentOnInk: CORAL[200],
  tint: STONE[800],
  tintInk: INK[25],
  /** Resting fill for chips, tag pills, and secondary buttons. */
  chip: STONE[875],
  /** Hover and pressed fill for controls sitting on canvas, sidebar, or chips. */
  control: STONE[800],
  tile: LOGO_TILE.ground,
  brandFrom: VIOLET[300],
  brandTail: CORAL[300],
  brandTo: BRAND.coral,
  canvas: STONE[925],
  /** The same coral primary on graphite, ink label (6.90:1); it hovers LIGHTER
   *  here (8.66:1), the direction a hover moves on a dark ground. */
  cta: BRAND.coral,
  ctaInk: INK[910],
  ctaHover: CORAL[300],
  /** Lifted coral so links stay AA on elevated chips and hover fills. */
  link: CORAL[400],
  linkHover: CORAL[300],
  chartViolet: VIOLET[400],
  chartCoral: CORAL[400],
  chartTeal: TEAL[400],
  chartAmber: AMBER[400],
  chartSky: SKY[400],
  chartSlate: SLATE[400],
  danger: RED[400],
  dangerInk: RED[300],
  dangerLine: RED[950],
  dangerSoft: RED[925],
  /** Captions and placeholders: ≥4.5:1 on canvas, panel, chip, and hover. */
  faint: INK[425],
  glass: STONE[875],
  ink: INK[25],
  line: STONE[750],
  lineStrong: STONE[650],
  markCursor: BRAND.coral,
  markLavender: BRAND.violet,
  markRefract: CORAL[300],
  /** Secondary labels, nav, and metadata: ≥7:1 on canvas, panel, chip, and hover. */
  muted: INK[350],
  overlay: STONE[875],
  raised: STONE[850],
  shadow: INK.black,
  onFill: INK.white,
  drop: INK.black,
  success: EMERALD[400],
  successInk: EMERALD[300],
  successSoft: EMERALD[950],
  surface: STONE[875],
  warn: AMBER[300],
  warnInk: AMBER[300],
  warnSoft: AMBER[950],
} as const;

/** Either theme's values. Both objects carry the same keys, so a helper can take
 *  whichever one the calling surface already has in hand. */
export type Theme = typeof LIGHT | typeof DARK;

/** A semantic role — a key of LIGHT and DARK alike. */
export type Role = keyof typeof LIGHT;
