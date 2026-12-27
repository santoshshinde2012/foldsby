import type { JSX } from "react";
import {
  MARK_BACK,
  MARK_BACK_COLOR,
  MARK_FRONT,
  MARK_FRONT_COLOR,
  MARK_SLIT,
  MARK_SLIT_COLOR,
  MARK_TILE_VIEWBOX,
} from "../../ui/mark";

export function BrandMark({ size }: { size: number }): JSX.Element {
  return (
    <svg aria-hidden="true" viewBox={MARK_TILE_VIEWBOX} width={size} height={size}>
      <rect {...MARK_BACK} fill={MARK_BACK_COLOR} />
      <rect {...MARK_FRONT} fill={MARK_FRONT_COLOR} />
      <rect {...MARK_SLIT} fill={MARK_SLIT_COLOR} />
    </svg>
  );
}
