// Colour arithmetic and the formats each output needs. No palette here — only
// functions of a hex, so every consumer formats a role the same way.

/** `#RRGGBB` → `[r, g, b]`, 0–255. */
export function rgbOf(color: string): [number, number, number] {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The extension's `R G B` triple, which Tailwind's `rgb(var(--x) / <alpha>)`
 *  mapping needs so an opacity modifier (`bg-surface/60`) works. */
export function triple(color: string): string {
  return rgbOf(color).join(" ");
}
