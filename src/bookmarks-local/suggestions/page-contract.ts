import { z } from "zod";
import type { MarkCapsule } from "../../ui/mark";

// No model, note, rule or recovery data crosses into the isolated view.
// A folder ID is only a selection from the worker's reviewed snapshot.
export interface PageCardOptions {
  token: string;
  url: string;
  css: string;
  fonts: string[];
  dir: "ltr" | "rtl";
  lang: string;
  brand: string;
  heading: string;
  title: string;
  current: string;
  proposedId: string;
  reason: string;
  folders: { id: string; path: string }[];
  icons: {
    viewBox: string;
    capsules: (MarkCapsule & { fill: string })[];
    close: string[];
    stroke: string;
  };
  labels: {
    replace: string;
    move: string;
    alternate: string;
    confirm: string;
    keep: string;
    dismiss: string;
    undo: string;
    finish: string;
    failed: string;
  };
}

export const CardAction = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("move"), id: z.string().min(1).max(256) }).strict(),
  z.object({ kind: z.literal("replace"), id: z.string().min(1).max(256) }).strict(),
  z.object({ kind: z.literal("keep") }).strict(),
  z.object({ kind: z.literal("dismiss") }).strict(),
  z.object({ kind: z.literal("undo") }).strict(),
  z.object({ kind: z.literal("finish") }).strict(),
]);

export type CardAction = z.infer<typeof CardAction>;
