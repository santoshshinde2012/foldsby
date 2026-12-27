import { formatList, t } from "../i18n";

export const filingRationale = {
  /** An existing folder shares words with the page. `words` may be empty. */
  matches: (folder: string, words: readonly string[]): string =>
    words.length > 0
      ? t("common_filing_rationale_matches", { folder, words: formatList(words, "unit") })
      : t("common_filing_rationale_matches_topic", { folder }),
  /** The page's subject belongs in a broader folder the user already has. */
  belongs: (topic: string, folder: string): string =>
    t("common_filing_rationale_belongs", { folder, topic }),
  /** A new folder named after the page's subject. */
  topic: (topic: string): string => t("common_filing_rationale_topic", { topic }),
  /** A broad standard category. */
  category: (category: string): string => t("common_filing_rationale_category", { category }),
  /** Nothing clear: the default folder. */
  fallback: (): string => t("common_filing_rationale_default"),
  /** Filing memory: the user filed this key there before. `exists` is whether
   *  that folder is still there (otherwise it is being created again). */
  memory: (key: string, folder: string, exists: boolean): string =>
    exists
      ? t("common_filing_rationale_memory", { folder, key })
      : t("common_filing_rationale_memory_recreate", { folder, key }),
} as const;
