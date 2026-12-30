import { QUERY_LIMITS } from "../lib/bookmarks/search";

// The only capture contains a literal term. Never interpolate whitespace,
// punctuation or regexp operators from the address bar into this expression.
export function matchPattern(text: string) {
  const words = text.slice(0, QUERY_LIMITS.MAX_QUERY_CHARS).match(/[\p{L}\p{M}\p{N}]+/gu);
  if (!words) return null;
  const terms = [...new Set(words.slice(0, QUERY_LIMITS.MAX_TOKENS))].sort(
    (a, b) => b.length - a.length,
  );
  return new RegExp(`(${terms.join("|")})`, "iu");
}
