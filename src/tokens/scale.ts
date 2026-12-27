/**
 * Corner radii, in px.
 *
 * `pill` is 9999 rather than 999: both round the same, and 9999 is what the
 * React side emits (`rounded-full`), so a grep for one finds the other.
 */
export const RADIUS_STEPS = { sm: 8, md: 14, lg: 20 } as const;

export const RADIUS = {
  /** Hairline rounding — a meter's fill, a 2–3px bar or tick, a caret. Tailwind
   *  `rounded-sm`. */
  "2xs": 8,
  /** Inline marks — a diff highlight, a `<kbd>`, a code span. Tailwind `rounded`. */
  xs: 8,
  /** Dense chips and the smallest tap targets. Tailwind `rounded-md`. */
  sm: 8,
  /** The default control radius: buttons at the `sm` step, inputs, list rows,
   *  icon tiles. Tailwind `rounded-lg`. */
  md: 8,
  /** Buttons at the `md` step, cards, menus. Tailwind `rounded-xl`. */
  lg: 14,

  xl: 20,
  /** Hero tiles and the largest containers. Tailwind `rounded-2.5xl`. */
  "2xl": 20,
  /** Fully round — pills, dots, avatars. */
  pill: 9999,
} as const;

/**
 * Tailwind's `rounded-*` steps, collapsed onto RADIUS_STEPS (TIGHTENED
 * 2026-10). Both apps' Tailwind themes read this — the extension's
 * `borderRadius` and the site's `@theme` `--radius-*` — so `rounded-lg` is
 * not a fourth radius that only Tailwind knows about.
 */
export const TAILWIND_RADIUS = {
  xs: RADIUS_STEPS.sm,
  sm: RADIUS_STEPS.sm,
  DEFAULT: RADIUS_STEPS.sm,
  md: RADIUS_STEPS.sm,
  lg: RADIUS_STEPS.sm,
  xl: RADIUS_STEPS.md,
  "2xl": RADIUS_STEPS.lg,
  "2.5xl": RADIUS_STEPS.lg,
  "3xl": RADIUS_STEPS.lg,
} as const;

export const SPACE = {
  /** One device pixel of optical nudge — a glyph onto its baseline, a hairline
   *  inset. Tailwind `px`. */
  px: 1,
  /** Hairline separation — an icon from its own label at small sizes. */
  "0.5": 2,
  /** Tight inline pairs. */
  1: 4,
  /** An icon and its label. */
  1.5: 6,
  /** The default gap between related controls. */
  2: 8,

  2.5: 10,
  3: 12,
  /** A roomy control's inline padding. Tailwind `3.5`. */
  3.5: 14,
  4: 16,
  5: 20,
  6: 24,
  /** A header's top inset in a comfortable window. Tailwind `7`. */
  7: 28,
  8: 32,
} as const;

export const DENSITY = {
  compact: {
    /** Padding inside a card or panel. */
    card: SPACE[3],
    /** Between two sections of a surface. */
    section: SPACE[3],
    /** Between two controls in a row. */
    control: SPACE[2],
    /** Between an icon and its label. */
    inline: SPACE[1.5],
    /** Between a label and the control it names. */
    field: SPACE[1.5],
  },
  comfortable: {
    card: SPACE[5],
    section: SPACE[4],
    control: SPACE[3],
    inline: SPACE[2],
    field: SPACE[2],
  },
} as const;

type Density = keyof typeof DENSITY;

export function densityVars(density: Density): string {
  const d = DENSITY[density];
  return `--tg-pad-card:${d.card}px;--tg-gap-section:${d.section}px;--tg-gap-control:${d.control}px;`;
}

export const DOT = 6;

export const CONTROL = {
  chip: 24,
  /** Dense rows, toolbars, header chrome. Tailwind `h-8`. */
  sm: 32,
  /** The default: form fields, primary buttons. Tailwind `h-10`. */
  md: 40,
  /** The least a control gets under a coarse pointer (a touch screen): WCAG
   *  2.5.5's 44px. Not a visual step — an icon button grows its hit area to it
   *  under `@media (pointer: coarse)`. */
  touch: 44,
} as const;

export const ICON = {
  xs: 12,
  sm: 14,
  md: 16,
} as const;

export const TEXT = {
  label: 11,
  /** Keyboard hints, counts, secondary metadata. */
  micro: 11,
  /** Captions, helper text, secondary rows. */
  caption: 12,
  /** Body and control labels — the default. */
  body: 13,
  /** Emphasised body: a card title, a tile label. */
  lead: 14,
  /** Section headings. */
  heading: 16,
  /** Surface titles. */
  title: 18,
  /** Page titles and empty-state headlines. */
  display: 24,
} as const;

/**
 * Font weights.
 *
 * Four, because the fonts these surfaces render in have four masters. See the
 * header for what the half-steps cost.
 */
export const WEIGHT = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

/**
 * The font stacks, written once.
 *
 * `sans` and `serif` are the same two lists `tailwind.config.ts` gives the
 * React pages — the sans is the union all three hand-written stacks were
 * reaching for, and the serif is the editorial display face the brand uses for
 * the wordmark and for view titles. A surface that spells the wordmark in the
 * sans stack is not showing the same logotype as the settings page.
 */
export const FONT = {
  sans:
    'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", ' +
    'Roboto, "Helvetica Neue", Arial, sans-serif',
  serif:
    '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, Cambria, ' +
    '"Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
} as const;

/**
 * Letter-spacing.
 *
 * Two values, because the product has two jobs for tracking. The 10px
 * small-caps eyebrow (TEXT.label) is unreadable without it, and a large
 * tight-set heading needs a touch of negative. Everything between takes none.
 *
 * There were six values across the three stylesheets for the eyebrow alone —
 * .01, .03, .04, .05, .06 and .08em — on a label that is always uppercase,
 * always 10px, and always the same thing.
 */
export const TRACK = {
  /** Uppercase small-caps labels. Always paired with TEXT.label. */
  label: 0.06,
  /** Headings and wordmarks at 16px and up. */
  tight: -0.01,
} as const;

/**
 * Line-height, unitless.
 *
 * Four steps. The 11px helper line under a control had three different
 * leadings depending on which surface it was on (1.3, 1.35 and 1.5), which is
 * visible as soon as two of them stack.
 */
export const LEAD = {
  /** Single-line controls, where the box sets the height. */
  tight: 1.2,
  /** UI labels and captions that may wrap to two lines. */
  ui: 1.35,
  /** Body copy. */
  body: 1.5,
  /** Long-form prose — a result, a summary, an explanation. */
  prose: 1.6,
} as const;

export const MOTION = {
  /** The entrance: distance in px, and the scale it grows from. */
  rise: { distance: 8, scale: 0.985 },

  duration: { fast: 150, base: 150, rise: 150, slow: 300, reveal: 300, blink: 1060, pulse: 1400 },

  ease: "cubic-bezier(0.22, 1, 0.36, 1)",
} as const;

export const BUTTON = {
  /** Dense rows, toolbars, inline actions. */
  sm: { height: CONTROL.sm, radius: RADIUS.md, padX: 12, gap: 6, text: TEXT.caption },
  /** The default: footers, form submits, the one hero action. */
  md: { height: CONTROL.md, radius: RADIUS.lg, padX: 16, gap: 8, text: TEXT.body },

  weight: WEIGHT.medium,
  /** The tactile press. `scale`, not `translateY`: a button that moves down on
   *  press shifts its neighbours' apparent baseline, and the three surfaces had
   *  0.5px down, 1px down, 2px up-on-hover and 0.97 scale between them. */
  press: 0.97,
  /** Transition duration, ms — MOTION's `base` step. */
  duration: MOTION.duration.base,
  disabledOpacity: 0.5,
} as const;

/**
 * The one focus treatment.
 *
 * `outline`, not `box-shadow`: Windows High Contrast strips a shadow along with
 * the border colour and repaints an outline in a system colour, so a
 * shadow-only ring leaves a control with no focus state there at all.
 *
 * `ring` is the SOFT halo a text field also draws, which every surface had been
 * spelling for itself — six specs across the three stylesheets and `.iw-field`,
 * running 2px/15%, 3px/18%, 3px/22%, 3px/30% and 3px/35%. It is a box-shadow by
 * nature (an outline cannot be tinted), so a field that draws one must ALSO
 * draw a transparent outline: it costs nothing normally, and forced-colors
 * repaints it in a system colour, which is the whole point of the note above.
 *
 * The alphas differ per theme because the ring sits on a near-white ground in
 * one and a deep indigo one in the other; a single value reads as either a
 * smudge or a glow depending on which.
 */

export const ARC = {
  /** Track opacity behind the moving head. */
  trackAlpha: 0.28,
  /** Stroke, px. */
  width: 2,
  /** One full turn, ms. */
  duration: 700,
} as const;

/**
 * Box sizes — every width, height, min/max and offset the site's stylesheet
 * writes, on the same 4px grid as SPACE and keyed the way Tailwind keys its
 * `w-*` / `h-*` steps (key × 4 = px): `--tg-size-3_5` is 14px, `--tg-size-72`
 * 288px. A size off this list is a new step, added here on purpose, or a
 * neighbour. Read as `var(--tg-size-<key>)` (`.` → `_`) in a sheet; the
 * extension's Tailwind `spacing` is this ladder too (`max-h-112`), and the
 * site's Tailwind steps are the same grid (`--spacing` × key).
 */
export const SIZE = {
  "0.5": 2,
  "1": 4,
  "1.5": 6,
  "2": 8,
  "2.5": 10,
  "3": 12,
  "3.5": 14,
  "4": 16,
  "4.5": 18,
  "5": 20,
  "5.5": 22,
  "6": 24,
  "7": 28,
  "8": 32,
  "8.5": 34,
  "9": 36,
  "10": 40,
  "11": 44,
  "11.5": 46,
  "13": 52,
  "13.5": 54,
  "14": 56,
  "15": 60,
  "18": 72,
  "20": 80,
  "22.5": 90,
  "24": 96,
  "26": 104,
  "28": 112,
  "30": 120,
  "35": 140,
  "36": 144,
  "40": 160,
  "44": 176,
  "45": 180,
  "47": 188,
  "48": 192,
  "52": 208,
  "55": 220,
  "56": 224,
  "59": 236,
  "60": 240,
  "64": 256,
  "65": 260,
  "68": 272,
  "72": 288,
  "80": 320,
  "86": 344,
  "88": 352,
  "90": 360,
  "104": 416,
  "105": 420,
  "108": 432,
  "112": 448,
  "115": 460,
  "120": 480,
  "128": 512,
  "140": 560,
  "144": 576,
  "155": 620,
  "160": 640,
  "168": 672,
  "220": 880,
  "270": 1080,
  "360": 1440,
} as const;

/** A SIZE step as a CSS length, for the stylesheets written in TypeScript
 *  (`width:${sz("3.5")}` is 14px). */
export const sz = (key: keyof typeof SIZE): string => `${SIZE[key]}px`;

export const STROKE = { hairline: 1, strong: 2, heavy: 3, hit: 14 } as const;

/** How far an underline sits below its text. */
export const UNDERLINE = { offset: 2 } as const;

export const FOCUS = {
  width: 2,
  offset: 2,
  /** A ring hugging a small control (a chip, a tab) where 2px would touch its neighbour. */
  offsetTight: 1,
  ring: { width: 3, alphaLight: 0.3, alphaDark: 0.35 },
} as const;

export const SHADOW = {
  /** A chip or a knob lifting off its track; a label's text-shadow. */
  sm: "0 1px 2px",
  /** The contact layer under floating chrome — the tight, dark drop right at
   *  the edge that a wide soft shadow sits on top of (elevation()'s first
   *  layer at steps 2 and 3). */
  contact: "0 1px 2px",
  /** A small floating control — the launcher, a hover card. */
  md: "0 4px 12px",

  lg: "0 10px 30px -6px",
  /** A card that owns the page — the consent card, the capture chooser. */
  xl: "0 10px 30px -6px",
  /** The halo around a live or selected control (4px spread). */
  halo: "0 0 0 4px",
  /** A spread so large it dims everything outside the element: the scrim a
   *  region selection cuts out of the page. */
  scrim: "0 0 0 100000px",
} as const;

export function scaleVars(density: Density = "compact"): string {
  const radius = Object.entries(RADIUS)
    .map(([k, v]) => `--tg-r-${k}:${v}px;`)
    .join("");
  const control = Object.entries(CONTROL)
    .map(([k, v]) => `--tg-h-${k}:${v}px;`)
    .join("");

  const text = Object.entries(TEXT)
    .map(([k, v]) => `--tg-t-${k}:${v}px;`)
    .join("");
  const icon = Object.entries(ICON)
    .map(([k, v]) => `--tg-icon-${k}:${v}px;`)
    .join("");
  const weight = Object.entries(WEIGHT)
    .map(([k, v]) => `--tg-w-${k}:${v};`)
    .join("");

  const CSS_SPACE = [
    "px",
    "0.5",
    "1",
    "1.5",
    "2",
    "2.5",
    "3",
    "3.5",
    "4",
    "5",
    "6",
    "7",
    "8",
  ] as const;
  const space = CSS_SPACE.map(
    (k) => `--tg-sp-${k.replace(".", "_")}:${SPACE[k as unknown as keyof typeof SPACE]}px;`,
  ).join("");
  const track = Object.entries(TRACK)
    .map(([k, v]) => `--tg-ls-${k}:${v}em;`)
    .join("");
  const lead = Object.entries(LEAD)
    .map(([k, v]) => `--tg-lh-${k}:${v};`)
    .join("");
  const d = MOTION.duration;
  const motion =
    `--tg-rise-y:${MOTION.rise.distance}px;--tg-rise-s:${MOTION.rise.scale};` +
    `--tg-dur-fast:${d.fast}ms;--tg-dur-base:${d.base}ms;--tg-dur-rise:${d.rise}ms;` +
    `--tg-dur-slow:${d.slow}ms;--tg-dur-reveal:${d.reveal}ms;--tg-dur-blink:${d.blink}ms;` +
    `--tg-dur-pulse:${d.pulse}ms;--tg-ease:${MOTION.ease};`;
  const shadow = Object.entries(SHADOW)
    .map(([k, v]) => `--tg-sh-${k}:${v};`)
    .join("");
  const button =
    `--tg-btn-h:${BUTTON.md.height}px;--tg-btn-r:${BUTTON.md.radius}px;` +
    `--tg-btn-px:${BUTTON.md.padX}px;--tg-btn-gap:${BUTTON.md.gap}px;` +
    `--tg-btn-t:${BUTTON.md.text}px;` +
    `--tg-btn-sm-h:${BUTTON.sm.height}px;--tg-btn-sm-r:${BUTTON.sm.radius}px;` +
    `--tg-btn-sm-px:${BUTTON.sm.padX}px;--tg-btn-sm-gap:${BUTTON.sm.gap}px;` +
    `--tg-btn-sm-t:${BUTTON.sm.text}px;` +
    `--tg-btn-w:${BUTTON.weight};--tg-btn-press:${BUTTON.press};` +
    `--tg-btn-off:${BUTTON.disabledOpacity};`;
  return (
    `${radius}--tg-r-circle:50%;${space}${control}${icon}${text}${weight}${button}${track}${lead}${motion}${shadow}` +
    `${densityVars(density)}--tg-dot:${DOT}px;` +
    `--tg-font:${FONT.sans};--tg-font-serif:${FONT.serif};--tg-font-mono:${FONT.mono};` +
    `--tg-focus-w:${FOCUS.width}px;--tg-focus-o:${FOCUS.offset}px;` +
    `--tg-focus-o-tight:${FOCUS.offsetTight}px;--tg-ul-o:${UNDERLINE.offset}px;` +
    `--tg-bw:${STROKE.hairline}px;--tg-bw-2:${STROKE.strong}px;--tg-bw-3:${STROKE.heavy}px;` +
    `--tg-ring-w:${FOCUS.ring.width}px;` +
    `--tg-arc-w:${ARC.width}px;--tg-arc-dur:${ARC.duration}ms;--tg-arc-a:${ARC.trackAlpha};`
  );
}

export const Z = {
  backdrop: -10,
  /** Behind its own parent — a decorative backdrop. */
  behind: -1,
  base: 0,
  /** One step up inside a component: a caret over its text, a handle. */
  raised: 1,
  lifted: 2,
  above: 3,
  stack: 5,
  /** A sticky header or rail over the rows it scrolls past. */
  sticky: 10,
  dropdown: 20,
  header: 30,
  drawer: 40,
  /** A modal and its scrim. */
  modal: 50,
  toast: 60,
  /** A tooltip, over everything in its document. */
  tooltip: 80,
  /** The persistent floating launcher on a host page — yields to everything. */
  hostLauncher: 2147483645,

  hostPopover: 2147483646,

  hostOverlay: 2147483647,
} as const;

/**
 * The three tile steps.
 *
 * Three rather than six, and the mark is a fixed fraction of the box (~0.55) at
 * each, so the beam's optical weight is the same whichever step a surface
 * picks. The old sizes ran 24/28/38/40/48 with mark ratios from 0.53 to 0.58 —
 * close enough that nobody noticed, far enough that no two tiles matched.
 */
export const BRAND_TILE = {
  sm: { box: 28, mark: 16, radius: RADIUS.md },

  md: { box: 40, mark: 22, radius: RADIUS.lg },
  /** A page's masthead — Settings, Welcome. */
  lg: { box: 48, mark: 26, radius: RADIUS.xl },
} as const;
