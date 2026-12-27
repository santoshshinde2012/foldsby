import { INK } from "./primitives.ts";
import type { Theme } from "./semantic.ts";

export function elevation(t: Theme, step: 1 | 2 | 3): string {
  const a = t.shadow === INK.black ? [0.5, 0.6, 0.7] : [0.06, 0.16, 0.22];
  const c = (i: number): string => alpha(t.shadow, a[i]!);
  if (step === 1) return `0 1px 2px ${c(0)}, 0 4px 12px ${c(0)}`;
  if (step === 2) return `0 2px 6px ${c(0)}, 0 12px 32px -4px ${c(1)}`;
  return `0 2px 6px ${c(0)}, 0 12px 32px -4px ${c(1)}, 0 24px 56px -12px ${c(2)}`;
}

export function alpha(hex: string, a: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
