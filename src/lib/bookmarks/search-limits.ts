/** Per-query bounds. BOOKMARK_LIMITS in shared/bookmarks.ts bounds what we
 *  PERSIST; these bound the work one keystroke can ask for, because search runs
 *  on every input event over the user's entire library. A 40KB paste into the
 *  search box must not turn into 40,000 substring scans per bookmark. */
export const QUERY_LIMITS = {
  /** Longest query we look at. Beyond this the tail cannot change the ranking. */
  MAX_QUERY_CHARS: 200,
  /** Most terms we'll AND together. */
  MAX_TOKENS: 24,
  /** Most non-gating terms (filler + temporal leftovers + related terms). */
  MAX_SOFT_TERMS: 16,
  /** Largest N we honour in "N days/weeks/months/years ago" and "in the last
   *  N days"; a bigger number is clamped to this, never refused. */
  MAX_AGO_UNITS: 120,
} as const;
