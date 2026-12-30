import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import {
  DARK,
  FONT,
  WEIGHT,
  TRACK,
  LEAD,
  LIGHT,
  MOTION,
  SHADOW,
  SIZE,
  STROKE,
  TAILWIND_RADIUS,
  TEXT,
  triple,
} from "./src/tokens";

// The library and the toolbar popup share this palette. The page card
// supplies its own styles inside its shadow root.
const roles = [
  "canvas",
  "surface",
  "raised",
  "ink",
  "muted",
  "faint",
  "line",
  "lineStrong",
  "accent",
  "accentSoft",
  "accentText",
  "segmentOn",
  "segmentOnInk",
  "tint",
  "tintInk",
  "chip",
  "control",
  "scrim",
  "tile",
  "cta",
  "ctaInk",
  "ctaHover",
  "link",
  "success",
  "successSoft",
  "successInk",
  "chartViolet",
  "chartCoral",
  "chartTeal",
  "chartSky",
  "chartAmber",
  "chartSlate",
  "onFill",
  "danger",
  "dangerSoft",
  "dangerInk",
  "warnSoft",
  "warnInk",
  "shadow",
] as const;

const nameOf = (role: string) => role.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());

// Store channels separately so opacity modifiers such as bg-ink/95 work.
function variables(theme: typeof LIGHT | typeof DARK) {
  return Object.fromEntries(roles.map((role) => [`--${nameOf(role)}`, triple(theme[role])]));
}

function pixels(scale: Record<string, number>) {
  return Object.fromEntries(Object.entries(scale).map(([name, value]) => [name, `${value}px`]));
}

export default {
  content: ["./src/**/*.{tsx,html}", "!./src/**/*.test.tsx"],
  darkMode: "class",
  theme: {
    extend: {
      colors: Object.fromEntries(
        roles.map((role) => {
          const name = nameOf(role);
          return [role === "cta" ? "brand-cta" : name, `rgb(var(--${name}) / <alpha-value>)`];
        }),
      ),
      fontFamily: { sans: FONT.sans },
      fontSize: Object.fromEntries(
        Object.entries(TEXT).map(([name, size]) => [
          name,
          [size + "px", { lineHeight: String(size >= TEXT.heading ? LEAD.ui : LEAD.body) }],
        ]),
      ),
      fontWeight: Object.fromEntries(
        Object.entries(WEIGHT).map(([key, value]) => [key, String(value)]),
      ),
      letterSpacing: { tight: TRACK.tight + "em" },
      spacing: pixels(SIZE),
      borderRadius: pixels(TAILWIND_RADIUS),
      borderWidth: pixels({ DEFAULT: STROKE.hairline, 2: STROKE.strong }),
      boxShadow: { float: `${SHADOW.lg} rgb(var(--shadow) / 0.22)` },
      keyframes: {
        rise: {
          from: {
            opacity: "0",
            transform: `translateY(${MOTION.rise.distance}px) scale(${MOTION.rise.scale})`,
          },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
      },
      animation: { rise: `rise ${MOTION.duration.rise}ms ${MOTION.ease}` },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ":root": { colorScheme: "light", ...variables(LIGHT) },
        "html.dark": { colorScheme: "dark", ...variables(DARK) },
      });
    }),
  ],
} satisfies Config;
