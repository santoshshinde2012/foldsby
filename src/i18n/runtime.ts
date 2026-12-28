import { UI_LOCALES } from "../shared/languages";

// A test may replace the whole Chrome object. Keep catalog lookup behind the
// same narrow interface in both extension contexts and unit tests.
export type MessageSource = Pick<typeof chrome.i18n, "getMessage">;
export const TEST_MESSAGE_SOURCE = Symbol.for("foldsby.catalog");

export function lookupMessage(key: string, substitutions?: string[]): string {
  const source =
    globalThis.chrome?.i18n ??
    (globalThis as typeof globalThis & { [TEST_MESSAGE_SOURCE]?: MessageSource })[
      TEST_MESSAGE_SOURCE
    ];
  return source?.getMessage(key, substitutions) ?? "";
}
function locale() {
  const name = lookupMessage("common_catalog_locale");
  return UI_LOCALES.find((item) => item.chrome === name) ?? UI_LOCALES[0];
}
export const uiLanguage = () => locale().bcp47;
export const uiProductLanguage = () => locale().language;
export const uiDirection = () => (locale().language === "ar" ? "rtl" : "ltr");

/** The browser's own language tag, which carries the region the interface
 *  catalog may not (`en-AU` is shown the English catalog). "" when unknown. */
export function browserLanguage(): string {
  try {
    return globalThis.chrome?.i18n?.getUILanguage?.() ?? "";
  } catch {
    return ""; // an orphaned context throws from every chrome.* call
  }
}
