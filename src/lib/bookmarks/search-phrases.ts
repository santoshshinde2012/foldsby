import { QUERY_LIMITS } from "./search-limits";
import { topicKey } from "./topic-catalog";

// Inspect up to two UTF-16 units on either side so a letter outside the
// Basic Multilingual Plane is still recognized as a whole letter.
const word = /^[\p{L}\p{M}\p{N}+#]/u;
const lowSurrogate = /[\uDC00-\uDFFF]/u;

/** Topic terms are inferred. A substring or a typo in an unused alias is
 * insufficient to bring a bookmark into the results. */
export function containsPhrase(text: string, phrase: string, plural = false): boolean {
  if (!phrase) return false;
  for (let i = text.indexOf(phrase); i >= 0; i = text.indexOf(phrase, i + 1)) {
    if (i) {
      const before = lowSurrogate.test(text[i - 1]!) ? i - 2 : i - 1;
      if (word.test(text.slice(before, i))) continue;
    }
    let end = i + phrase.length;
    if (plural && text[end] === "s") end++;
    if (!word.test(text.slice(end, end + 2))) return true;
  }
  return false;
}

export function topicTermMatches(terms: string, token: string): boolean {
  // tokenizeQuery folds one trailing plural s on Latin words of length > 4.
  const plural =
    token.length >= 4 && !token.endsWith("s") && /^[\p{Script=Latin}0-9]+$/u.test(token);
  return containsPhrase(terms, /\P{ASCII}/u.test(token) ? topicKey(token) : token, plural);
}

/** Extract literal phrases before parsing dates and stop words. The ordinary
 * tokenizer would also turn programming-language names like C# and C++ into
 * a search for the single letter C. Preserve these as literals too. */
const literal =
  /"([^"]+)"|“([^”]+)”|(?<![\p{L}\p{M}\p{N}])[\p{L}\p{M}\p{N}]+[+#]+(?![\p{L}\p{M}\p{N}+#])/gu;

export function extractPhrases(query: string): { text: string; phrases: string[] } {
  const phrases = new Set<string>();
  const text = query
    .slice(0, QUERY_LIMITS.MAX_QUERY_CHARS)
    .replace(literal, (match, straight?: string, curly?: string) => {
      const phrase = topicKey(straight ?? curly ?? match);
      if (phrase && phrases.size < QUERY_LIMITS.MAX_TOKENS) phrases.add(phrase);
      return " ";
    });
  return { text: phrases.size ? text : query, phrases: [...phrases] };
}
