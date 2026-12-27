import { uiLanguage } from "./runtime";

const cache = new Map<string, unknown>();

function cached<T>(kind: string, options: object | undefined, make: (lang: string) => T): T {
  const lang = uiLanguage();
  const id = `${kind}|${lang}|${options ? JSON.stringify(options) : ""}`;
  let hit = cache.get(id) as T | undefined;
  if (hit === undefined) {
    hit = make(lang);
    cache.set(id, hit);
  }
  return hit;
}

/** `1234.5` → "1,234.5" (en), "1 234,5" (fr), "1.234,5" (de). */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return cached("n", options, (lang) => new Intl.NumberFormat(lang, options)).format(value);
}

const DATE_PRESETS = {
  /** "Sep 17, 2026" */
  date: { dateStyle: "medium" },
  /** "9:41 AM" */
  time: { timeStyle: "short" },
  /** "Sep 17, 2026, 9:41 AM" */
  dateTime: { dateStyle: "medium", timeStyle: "short" },
  /** "September 17" */
  monthDay: { month: "long", day: "numeric" },
  /** "September 2026" */
  monthYear: { month: "long", year: "numeric" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

type DatePreset = keyof typeof DATE_PRESETS;

/** A date in the interface language, by preset or explicit options. */
export function formatDateTime(
  when: Date | number,
  shape: DatePreset | Intl.DateTimeFormatOptions = "dateTime",
): string {
  const options = typeof shape === "string" ? DATE_PRESETS[shape] : shape;
  return cached("d", options, (lang) => new Intl.DateTimeFormat(lang, options)).format(when);
}
export function formatList(
  items: readonly string[],
  type: Intl.ListFormatType = "conjunction",
  style: Intl.ListFormatStyle = "long",
): string {
  const options = { type, style } as const;
  return cached("l", options, (lang) => new Intl.ListFormat(lang, options)).format(items);
}
