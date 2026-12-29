import { describe, expect, it } from "vitest";
import { DARK, LIGHT, type Theme } from "./semantic";

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = channel((n >> 16) & 255);
  const g = channel((n >> 8) & 255);
  const b = channel(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const first = luminance(foreground);
  const second = luminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

const grounds = (theme: Theme) =>
  [theme.canvas, theme.raised, theme.surface, theme.chip, theme.control] as const;

describe("theme contrast", () => {
  for (const [name, theme] of [
    ["light", LIGHT],
    ["dark", DARK],
  ] as const) {
    it(`${name} primary, secondary, and muted text meet the contrast floors`, () => {
      for (const ground of grounds(theme)) {
        expect(contrast(theme.ink, ground)).toBeGreaterThanOrEqual(12);
        expect(contrast(theme.muted, ground)).toBeGreaterThanOrEqual(7);
        expect(contrast(theme.faint, ground)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${name} primary actions, links and focus indicators stay distinct`, () => {
      for (const fill of [theme.cta, theme.ctaHover])
        expect(contrast(theme.ctaInk, fill)).toBeGreaterThanOrEqual(4.5);
      for (const ground of grounds(theme)) {
        expect(contrast(theme.link, ground)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme.accent, ground)).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(theme.accentText, theme.accentSoft)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name} accent text stays readable on the active segment wash`, () => {
      expect(contrast(theme.segmentOnInk, theme.segmentOn)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.tintInk, theme.tint)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
