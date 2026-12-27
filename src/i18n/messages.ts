import { formatNumber } from "./format";
type PluralCategory = Intl.LDMLPluralRule;
import { lookupMessage, uiLanguage } from "./runtime";

type Catalog = typeof import("../../locales/en/messages.json");
type AnyKey = Extract<keyof Catalog, string>;

/** A key of one plural group (`…_one`, `…_other`, …). Reach these via `tp`. */
export type PluralKey = Extract<AnyKey, `${string}_${PluralCategory}`>;

/** Every key `t()` accepts: an English catalog key that is not a plural form. */
export type MessageKey = Exclude<AnyKey, PluralKey>;

/** The base of a plural group: `x` for `x_one` / `x_other`. */
export type PluralBase = {
  [K in AnyKey]: K extends `${infer Base}_other` ? Base : never;
}[AnyKey];

/** A value for a placeholder. Numbers are formatted in the interface language. */
type Substitution = string | number;

/** The placeholder names the English entry for `K` declares. */
export type PlaceholderName<K extends AnyKey> = Catalog[K] extends { placeholders: infer P }
  ? Extract<keyof P, string>
  : never;

/** `[]` for a key without placeholders, `[subs]` naming exactly its own. */
type SubsArg<N extends string> = [N] extends [never]
  ? []
  : [subs: { readonly [P in N]: Substitution }];

type PluralSubs<B extends PluralBase> = Exclude<
  PlaceholderName<Extract<`${B}_other`, AnyKey>>,
  "count"
>;

type SubsRecord = Readonly<Record<string, Substitution>>;

const warned = new Set<string>();

/** A missing key renders as itself — loud enough to be reported, never blank. */
function missing(key: string): string {
  if (import.meta.env.DEV && !warned.has(key)) {
    warned.add(key);
    console.warn(`[i18n] no message for "${key}" — add it to locales/en/messages.json`);
  }
  return key;
}

/** Chrome takes at most nine substitutions and answers `undefined` past that. */
const MAX_SUBSTITUTIONS = 9;

function positional(subs: SubsRecord | undefined): string[] | undefined {
  if (!subs) return undefined;
  const names = Object.keys(subs).sort();
  if (names.length === 0) return undefined;
  if (import.meta.env.DEV && names.length > MAX_SUBSTITUTIONS) {
    console.warn(`[i18n] ${names.length} substitutions; chrome.i18n accepts ${MAX_SUBSTITUTIONS}`);
  }
  return names.map((name) => {
    const value = subs[name];
    return typeof value === "number" ? formatNumber(value) : String(value ?? "");
  });
}

export function t<K extends MessageKey>(key: K, ...args: SubsArg<PlaceholderName<K>>): string {
  const [subs] = args as [SubsRecord?];
  return lookupMessage(key, positional(subs)) || missing(key);
}

const rulesByLanguage = new Map<string, Intl.PluralRules>();

/** The CLDR category `count` falls in, in the interface language. */
export function pluralCategory(count: number): PluralCategory {
  const lang = uiLanguage();
  let rules = rulesByLanguage.get(lang);
  if (!rules) {
    rules = new Intl.PluralRules(lang);
    rulesByLanguage.set(lang, rules);
  }
  return rules.select(count) as PluralCategory;
}

/**
 * A counted string: `<base>_<category>` for `count` under the interface
 * language's plural rules, falling back to `<base>_other`.
 *
 * `count` is also the `$count$` placeholder, formatted for the language, so
 * `subs` names every OTHER placeholder of the group.
 *
 * @example tp("bookmarks_header_status", count)
 */
export function tp<B extends PluralBase>(
  base: B,
  count: number,
  ...args: SubsArg<PluralSubs<B>>
): string {
  const [subs] = args as [SubsRecord?];
  const positions = positional({ ...subs, count });
  const exact = lookupMessage(`${base}_${pluralCategory(count)}`, positions);
  if (exact) return exact;
  // Chrome falls back per MESSAGE, so a category English lacks (`few`) that the
  // shown catalog lacks too resolves to nothing: `_other` is the floor.
  return lookupMessage(`${base}_other`, positions) || missing(`${base}_other`);
}
