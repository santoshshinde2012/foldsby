import { BRAND } from "@/tokens";

export type MarkCapsule = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rx: number;
};

/** Back capsule — violet “other layer”. 118/150/170/240/85 on 512 → 24 grid. */
export const MARK_BACK: MarkCapsule = {
  x: 5.53125,
  y: 7.03125,
  width: 7.96875,
  height: 11.25,
  rx: 3.984375,
};

/** Front capsule — coral selection / action. 224/122/170/268/85 on 512. */
export const MARK_FRONT: MarkCapsule = {
  x: 10.5,
  y: 5.71875,
  width: 7.96875,
  height: 12.5625,
  rx: 3.984375,
};

/** Cream slit through the overlap. 248/190/28/132/14 on 512. */
export const MARK_SLIT: MarkCapsule = {
  x: 11.625,
  y: 8.90625,
  width: 1.3125,
  height: 6.1875,
  rx: 0.65625,
};

/**
 * The frame the BRAND mark is drawn in — the capsules' own bounds, squared
 * and centred, with a hair of air (0.28 of a unit) so antialiasing never
 * clips an edge.
 *
 * The 24 grid is the master's 512 artboard, and the capsules fill 54% of it.
 * Every tile then sized the whole artboard to ~0.55 of itself (BRAND_TILE in
 * ui/brand.ts), so the logo a user actually saw was 0.54 × 0.55 = 30% of its
 * tile: an 8px smudge of violet and coral inside a 28px graphite square, on
 * every surface that wears it. Drawn in this frame, the 0.55 BRAND_TILE
 * promises is the capsules' size, which is what it always meant.
 *
 * The `mono` reduction keeps the full 24 grid: it is an ICON, sized by the
 * button or trigger it sits in beside other 24-grid glyphs.
 */
export const MARK_TILE_VIEWBOX = "5.25 5.25 13.5 13.5";

export const MARK_BACK_COLOR = BRAND.violet;

export const MARK_FRONT_COLOR = BRAND.coral;

export const MARK_SLIT_COLOR = BRAND.cream;
