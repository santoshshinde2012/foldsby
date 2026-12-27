/** Bounded Damerau-Levenshtein check: true when `a` and `b` differ by one edit. */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const left = a.length;
  const right = b.length;
  if (Math.abs(left - right) > 1) return false;
  if (left > right) return withinOneEdit(b, a);
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < left && j < right) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (left === right) {
      if (a[i + 1] === b[j] && a[i] === b[j + 1]) {
        i += 2;
        j += 2;
        continue;
      }
      i += 1;
      j += 1;
      continue;
    }
    j += 1;
  }
  return edits + (right - j) + (left - i) <= 1;
}

export const TYPO_MIN_CHARS = 5;

export function typoCandidates(token: string, vocabulary: Iterable<string>): string[] {
  if (token.length < TYPO_MIN_CHARS) return [];
  const hits: string[] = [];
  for (const word of vocabulary) {
    if (Math.abs(word.length - token.length) > 1) continue;
    if (withinOneEdit(token, word)) hits.push(word);
    if (hits.length >= 8) break;
  }
  return hits;
}
