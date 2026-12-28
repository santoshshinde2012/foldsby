import { hasUnspacedScript, segmentUnspaced } from "@/shared";
import { QUERY_LIMITS } from "./search-limits";
import { activeQueryLanguage, type QueryLanguage } from "./search-temporal";

export { QUERY_LIMITS };

// --- Query tokenizing -------------------------------------------------------

// Words that carry no retrieval signal of their own. This list is deliberately
// much smaller than the shared STOP_WORDS: that one exists to make FOLDER NAMES
// comparable and drops "app", "page", "index", "io", "co" — every one of which
// is a thing people actually search for. Using it here meant a query for
// "app tutorial" searched for "tutorial" and returned the CLI one.
//
// Nothing here is dropped, either. A filler word is demoted to a soft term, so
// "the react article I saved" still requires react + article while "the" and
// "I" only nudge the ranking — as against requiring all five, which matches
// nothing, or silently deleting them, which is what made AND semantics a lie.
//
// English, and always applied. The interface language's own function words
// ("der", "la", "の") come from search-lexicon.ts and are applied beside these.
const FILLER_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "for",
  "to",
  "in",
  "on",
  "at",
  "by",
  "from",
  "with",
  "about",
  "that",
  "this",
  "it",
  "is",
  "was",
  "were",
  "be",
  "i",
  "me",
  "my",
  "mine",
  "we",
  "our",
  "some",
  "any",
  "find",
  "show",
  "save",
  "saved",
  "bookmark",
  "bookmarked",
]);

/** Terms a query asks for, split by whether they are allowed to exclude. */
export interface QueryTerms {
  /** Every result must match all of these (AND semantics). */
  required: string[];
  /** Lift a result but never gate it. */
  soft: string[];
}

/** Drop a plural "s" so "guides" finds "Guide". Latin-script words only — the
 *  same rule the shared tokenizer folds by — so "cafés" finds "Café" while
 *  trailing-s stemming stays away from Работа, where it means nothing. */
function stemPlural(token: string): string {
  if (!/^[\p{Script=Latin}0-9]+$/u.test(token)) return token;
  return token.length > 4 && token.endsWith("s") && !token.endsWith("ss")
    ? token.slice(0, -1)
    : token;
}

/**
 * Search's own tokenizer, split from the shared `tokenize()` on purpose.
 *
 * The shared one drops 1-char tokens and stop words — correct for its job,
 * which is producing a stable folder IDENTITY. For a query that was silently
 * destructive: "C" and "app" vanished from the token list (and, while it was
 * ASCII-only, so did 旅行 and Работа), and because the caller ANDs the tokens
 * that did survive, the query quietly became a broader one. Searching
 * "react 旅行" returned every React page in the library.
 *
 * Here nothing is discarded: a term is either required or soft. Deciding what
 * to do with a query that is ALL soft is the caller's job — searchBookmarks
 * knows whether a date came out of it first.
 *
 * Words are letters, marks and digits in any script — a Devanagari vowel sign
 * is a mark, and splitting on it cut Hindi words into one-letter fragments —
 * and an unspaced Chinese or Japanese run is split into its words by the same
 * segmenter the classifier uses, so the particle in "reactの記事" can be
 * filler instead of welding itself to a required term no title contains.
 */
export function tokenizeQuery(
  query: string,
  language: QueryLanguage = activeQueryLanguage(),
): QueryTerms {
  const runs = query.slice(0, QUERY_LIMITS.MAX_QUERY_CHARS).toLowerCase().match(WORD_RUN) ?? [];

  const required: string[] = [];
  const soft: string[] = [];
  const seen = new Set<string>();
  for (const run of runs) {
    for (const word of hasUnspacedScript(run) ? segmentUnspaced(run) : [run]) {
      if (seen.size >= QUERY_LIMITS.MAX_TOKENS) break;
      const term = stemPlural(word);
      if (seen.has(term)) continue; // a repeated word must not score twice
      seen.add(term);
      const filler = FILLER_WORDS.has(word) || language.filler.has(word) || LONE_KANA.test(word);
      (filler ? soft : required).push(term);
    }
  }

  return { required, soft };
}

/** A query word: letters, combining marks and digits, in any script. */
const WORD_RUN = /[\p{L}\p{M}\p{N}]+/gu;

/** A single hiragana is a particle or an inflection (の, に, た) once the
 *  segmenter has split a Japanese run — never a thing a title is about. */
const LONE_KANA = /^\p{Script=Hiragana}$/u;
