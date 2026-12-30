// Vector paths shared by the React UI and the isolated suggestion view.
export type IconShape =
  | { readonly p: string; readonly solid?: true }
  | { readonly c: readonly [cx: number, cy: number, r: number]; readonly solid?: true }
  | {
      readonly r: readonly [x: number, y: number, w: number, h: number];
      readonly rx?: number;
      readonly solid?: true;
    };
export const ICON_STROKE = {
  viewBox: "0 0 24 24",
  width: 2,
  linecap: "round",
  linejoin: "round",
} as const;
export const ICON_SHAPES = {
  filter: [{ p: "M3 5h18M6 12h12M9 19h6" }],
  sort: [{ p: "M8 20V4M4 8l4-4 4 4M16 4v16m-4-4 4 4 4-4" }],
  menu: [{ p: "M4 6h16M4 12h16M4 18h16" }],
  keyboard: [
    { r: [2, 5, 20, 14], rx: 3 },
    { p: "M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M9 15h6" },
  ],
  settings: [{ p: "M4 7h6m4 0h6M4 17h10m4 0h2" }, { c: [12, 7, 2] }, { c: [16, 17, 2] }],
  rewrite: [{ p: "M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" }, { p: "m15 5 4 4" }],
  sparkle: [
    {
      p: "m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z",
    },
  ],
  cpu: [
    { r: [4, 4, 16, 16], rx: 2 },
    { r: [9, 9, 6, 6] },
    { p: "M15 2v2" },
    { p: "M15 20v2" },
    { p: "M2 15h2" },
    { p: "M2 9h2" },
    { p: "M20 15h2" },
    { p: "M20 9h2" },
    { p: "M9 2v2" },
    { p: "M9 20v2" },
  ],
  video: [{ r: [2, 6, 13, 12], rx: 2 }, { p: "m15 10 6-3v10l-6-3" }],
  "file-text": [
    { p: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" },
    { p: "M14 2v5h5" },
    { p: "M9 13h6" },
    { p: "M9 17h6" },
  ],
  x: [{ p: "M18 6 6 18" }, { p: "m6 6 12 12" }],
  check: [{ p: "M20 6 9 17l-5-5" }],
  plus: [{ p: "M5 12h14" }, { p: "M12 5v14" }],
  search: [{ c: [11, 11, 8] }, { p: "m21 21-4.3-4.3" }],
  copy: [
    { r: [8, 8, 14, 14], rx: 2 },
    { p: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" },
  ],
  trash: [
    { p: "M3 6h18" },
    { p: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" },
    { p: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" },
  ],
  save: [{ p: "M5 4h11l3 3v13H5z" }, { p: "M8 4v5h7V4M8 20v-6h8v6" }],
  "alert-triangle": [
    {
      p: "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z",
    },
    { p: "M12 9v4" },
    { p: "M12 17h.01" },
  ],
  shield: [
    {
      p: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
    },
    { p: "m9 12 2 2 4-4" },
  ],
  bookmark: [{ p: "m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" }],
  code: [{ p: "m16 18 6-6-6-6" }, { p: "m8 6-6 6 6 6" }],
  key: [{ c: [7.5, 15.5, 3.5] }, { p: "m10 13 8.5-8.5M16 6.5l2.5 2.5M13.5 9.5l2 2" }],
  link: [
    { p: "M9 13a4 4 0 0 0 5.7.3l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.5 1.5" },
    { p: "M15 11a4 4 0 0 0-5.7-.3l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.5-1.5" },
  ],
  palette: [
    { c: [13.5, 6.5, 0.5], solid: true },
    { c: [17.5, 10.5, 0.5], solid: true },
    { c: [8.5, 7.5, 0.5], solid: true },
    { c: [6.5, 12.5, 0.5], solid: true },
    {
      p: "M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z",
    },
  ],
  more: [
    { c: [5, 12, 1.6], solid: true },
    { c: [12, 12, 1.6], solid: true },
    { c: [19, 12, 1.6], solid: true },
  ],
  folder: [{ p: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" }],
  "folder-move": [
    { p: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" },
    { p: "M12 11v4" },
    { p: "m10 13 2-2 2 2" },
  ],
  list: [{ p: "M8 6h13M8 12h13M8 18h13" }, { p: "M3 6h.01M3 12h.01M3 18h.01" }],
  "chevron-right": [{ p: "m9 18 6-6-6-6" }],
  info: [{ c: [12, 12, 10] }, { p: "M12 16v-4" }, { p: "M12 8h.01" }],
  "rotate-ccw": [{ p: "M3 12a9 9 0 1 0 3-6.7L3 8" }, { p: "M3 3v5h5" }],
  clock: [{ c: [12, 12, 10] }, { p: "M12 6v6l4 2" }],
  database: [
    { p: "M12 8c4.42 0 8-1.34 8-3s-3.58-3-8-3-8 1.34-8 3 3.58 3 8 3Z" },
    { p: "M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5" },
    { p: "M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3" },
  ],
  sparkles: [
    { p: "m12 3 1.9 4.3L18 9l-4.1 1.7L12 15l-1.9-4.3L6 9l4.1-1.7L12 3Z" },
    { p: "m19 14 .8 1.9L22 17l-2.2.9L19 20l-.8-2.1L16 17l2.2-1.1L19 14Z" },
  ],
} as const satisfies Record<string, readonly IconShape[]>;
export type IconName = keyof typeof ICON_SHAPES;
export const RTL_MIRRORED: ReadonlySet<IconName> = new Set<IconName>(["chevron-right"]);
