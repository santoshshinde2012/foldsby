import type { JSX, SVGProps } from "react";
import { ICON_SHAPES, ICON_STROKE, RTL_MIRRORED, type IconName, type IconShape } from "../ui/icons";

// `name` is omitted along with the geometry props: SVGProps carries an SVG
// `name` attribute, which would shadow the glyph name in <Icon /> and silently
// win the spread. No icon call site wants the attribute. `strokeWidth` is
// omitted because <Icon /> re-declares it as a number — SVGProps types it as
// `string | number`, which under exactOptionalPropertyTypes is not assignable.
type IconProps = { size?: number } & Omit<
  SVGProps<SVGSVGElement>,
  "width" | "height" | "viewBox" | "name" | "strokeWidth"
>;

/** One shape object as a JSX element. The string twin is `shapeSvg` in
 *  ui/icons.ts; both walk the same data, which is the whole point. */
function Shape({ s }: { s: IconShape }): JSX.Element {
  const solid = "solid" in s && s.solid ? { fill: "currentColor", stroke: "none" } : undefined;
  if ("p" in s) return <path d={s.p} {...solid} />;
  if ("c" in s) return <circle cx={s.c[0]} cy={s.c[1]} r={s.c[2]} {...solid} />;
  return (
    <rect
      x={s.r[0]}
      y={s.r[1]}
      width={s.r[2]}
      height={s.r[3]}
      {...(s.rx === undefined ? {} : { rx: s.rx })}
      {...solid}
    />
  );
}

export function Icon({
  name,
  size = 16,
  strokeWidth = ICON_STROKE.width,
  ...rest
}: { name: IconName; strokeWidth?: number } & IconProps): JSX.Element {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={ICON_STROKE.viewBox}
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap={ICON_STROKE.linecap}
      strokeLinejoin={ICON_STROKE.linejoin}
      aria-hidden="true"
      // The same mark iconSvg() puts on a glyph that points along the reading
      // direction; RTL_MIRROR_CSS in ui/global.css turns it round.
      data-rtl={RTL_MIRRORED.has(name) ? "mirror" : undefined}
      {...rest}
    >
      {ICON_SHAPES[name].map((s, i) => (
        <Shape key={i} s={s} />
      ))}
    </svg>
  );
}

/**
 * Build a named icon component.
 *
 * `defaultSize` exists because the call sites do: an alert triangle is a 14px
 * inline mark and a menu button is an 18px glyph, and those defaults were
 * already spelled out per-component before this file was a table. They are the
 * only per-icon parameter — the stroke, the grid and the caps come from
 * ICON_STROKE for all of them.
 */
function icon(name: IconName, defaultSize = 16) {
  return function NamedIcon({ size = defaultSize, ...rest }: IconProps): JSX.Element {
    return <Icon name={name} size={size} {...rest} />;
  };
}

export const AlertTriangleIcon = icon("alert-triangle", 14);
