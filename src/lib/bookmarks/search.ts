import { bookmarkSearchCache, type CachedBookmark } from "./search-cache";
import { QUERY_LIMITS } from "./search-limits";
import { tokenizeQuery } from "./search-query";
import { recencyBoost, scoreBookmark } from "./search-score";
import { activeQueryLanguage, parseTemporalQuery } from "./search-temporal";
import { typoCandidates } from "./search-typo";

//
// This is the brain behind "single click on the right bookmark": given the
// user's whole library and a query, rank the bookmarks so the one they want is
// at the top (and reachable by Enter). It's deliberately framework-free and
// side-effect-free so it can be unit-tested without a chrome.* fake — the
// chrome.bookmarks glue lives in lib/bookmarks/manager.ts.
//
// A query goes through three stages, all pure and all exported so they can be
// tested (and reused) on their own:
//
//   parseTemporalQuery ─ lifts "in spring", "last week", "3 days ago" out of
//                        the text into a date range + a soft term
//   tokenizeQuery ─────  splits what's left into REQUIRED terms and SOFT ones
//   scoreBookmark ─────  AND over the required terms, boosts for everything else
//
// Matching: every required token must hit somewhere (title / host /
// folder / url / note / tags / page metadata / folder context) — AND semantics, so "react hooks" doesn't surface a generic
// React page. Each hit is weighted by field (title > note > host > folder > url > context) with a
// word-boundary/prefix bonus; the date range, the soft terms and a gentle
// recency nudge then order the survivors. Nothing but a required token can
// exclude a bookmark, which is the rule that keeps a mis-read date from hiding
// the answer.
//
// Both reading stages speak English AND the interface language: English always,
// and the interface language's dates and function words from
// lib/bookmarks/search-lexicon.ts, chosen per query (see `activeQueryLanguage`).
//

/** A native bookmark, flattened with the folder context the manager needs to
 *  display, filter, and search it. Produced by lib/bookmarks/manager.ts. */
export interface ManagerBookmark {
  id: string;
  title: string;
  url: string;
  /** Lowercased host with a leading "www." stripped — the primary match key. */
  host: string;
  /** Immediate parent folder id. */
  parentId: string;
  /** Immediate parent folder display name ("" when sitting at a root). */
  folderName: string;
  /** Human path from the root, e.g. "Bookmarks Bar / Dev / Tools". */
  folderPath: string;
  /** Optional user-authored reason or excerpt, stored only for opted-in sources. */
  note?: string;
  /** User tags stored encrypted with the bookmark. */
  tags?: string[];
  /** Opt-in declared page description and keywords captured at save time. */
  pageMeta?: string;
  /** Searchable descriptions from this folder and its ancestors. */
  folderContext?: string;
  /** chrome.bookmarks dateAdded (ms epoch); 0 when unknown. */
  dateAdded: number;
}

interface ScoredBookmark {
  bm: ManagerBookmark;
  score: number;
}

export { QUERY_LIMITS } from "./search-limits";
export { tokenizeQuery } from "./search-query";
export type { QueryTerms } from "./search-query";
export {
  parseTemporalQuery,
  queryLanguageFor,
  activeQueryLanguage,
  type DateRange,
  type QueryLanguage,
  type TemporalQuery,
} from "./search-temporal";
export { scoreBookmark } from "./search-score";
export { isSafeBookmarkUrl, unopenableReason, hostOf } from "./search-url";

interface SearchOptions {
  extraTerms?: readonly string[];
  /** "now" for the recency boost and for resolving "last week" — injectable so
   *  tests stay deterministic. Defaults to Date.now() here, never inside the
   *  pure helpers. */
  now?: number;
  /** Cap the result list (0/undefined = no cap). */
  limit?: number;
}

/** Precompute one-edit neighbours once per query, not once per bookmark. */
export function typoCandidatesForQuery(
  tokens: readonly string[],
  vocabulary: ReadonlySet<string>,
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const token of tokens) {
    if (!map.has(token)) map.set(token, typoCandidates(token, vocabulary));
  }
  return map;
}

/**
 * Rank `items` for `query`. An empty query returns everything ordered by
 * recency (the manager shows this as the default/"Recent" view). A non-empty
 * query returns only matching bookmarks, best first.
 */
export function searchBookmarks(
  items: readonly ManagerBookmark[],
  query: string,
  opts: SearchOptions = {},
): ScoredBookmark[] {
  const now = opts.now ?? Date.now();
  const trimmed = query.trim();

  if (!trimmed) {
    const ranked = [...items]
      .sort((a, b) => b.dateAdded - a.dateAdded)
      .map((bm) => ({ bm, score: recencyBoost(bm.dateAdded, now) }));
    return opts.limit ? ranked.slice(0, opts.limit) : ranked;
  }

  // One reading of the interface language for both stages, so a date phrase
  // and the filler around it are judged by the same table.
  const language = activeQueryLanguage();
  const temporal = parseTemporalQuery(trimmed, now, language);
  const { required, soft } = tokenizeQuery(temporal.text, language);

  // What is allowed to gate, in order of preference: the content terms; then
  // nothing at all, because "saved last week" legitimately has no content terms
  // and the window is meant to rank every bookmark rather than exclude any;
  // then the filler, when filler is the whole query ("the" is still a thing the
  // user typed and expects an answer to); and failing all of that the raw text,
  // because tokenizing must never silently turn a query into match-everything.
  const tokens =
    required.length > 0
      ? required
      : temporal.range
        ? []
        : soft.length > 0
          ? soft
          : [trimmed.toLowerCase()];

  const extra: string[] = [];
  const seen = new Set<string>();
  // Soft terms already doing the gating must not also be scored as sweeteners.
  const sweeteners = tokens === soft ? [] : soft;
  for (const term of [...sweeteners, ...temporal.softTerms, ...(opts.extraTerms ?? [])]) {
    const t = term.toLowerCase();
    if (!t || seen.has(t) || seen.size >= QUERY_LIMITS.MAX_SOFT_TERMS) continue;
    seen.add(t);
    extra.push(t);
  }

  const related = [
    ...new Set((opts.extraTerms ?? []).map((term) => term.trim().toLowerCase()).filter(Boolean)),
  ].slice(0, QUERY_LIMITS.MAX_SOFT_TERMS);

  const cached = bookmarkSearchCache.refresh(items);
  const vocabulary = bookmarkSearchCache.vocabulary(cached);
  const typos = typoCandidatesForQuery(tokens, vocabulary);
  const scored: ScoredBookmark[] = [];
  for (const row of cached) {
    const score = scoreBookmark(
      row.bookmark,
      tokens,
      now,
      extra,
      temporal.range,
      related,
      row,
      vocabulary,
      typos,
    );
    if (score > 0) scored.push({ bm: row.bookmark, score });
  }
  rerankWithContext(scored, cached, tokens);
  scored.sort((a, b) => b.score - a.score || b.bm.dateAdded - a.bm.dateAdded);
  return opts.limit ? scored.slice(0, opts.limit) : scored;
}

const BM25_WEIGHT = 0.35;
const K1 = 1.2;
const B = 0.75;

/** Modest BM25 boost from title, notes, tags, path and folder keywords.
 *  It only reorders bookmarks that already passed the required-term gate. */
function rerankWithContext(
  scored: ScoredBookmark[],
  cached: readonly CachedBookmark[],
  tokens: readonly string[],
): void {
  if (scored.length < 2 || tokens.length === 0) return;
  const byId = new Map(cached.map((row) => [row.bookmark.id, row]));
  const docs = scored
    .map((row) => byId.get(row.bm.id))
    .filter((row): row is CachedBookmark => !!row);
  if (docs.length < 2) return;
  const prepared = docs.map((doc) => {
    const counts = new Map<string, number>();
    for (const token of doc.tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
    return { id: doc.bookmark.id, counts, length: doc.tokens.length || 1 };
  });
  const df = new Map<string, number>();
  let lengthSum = 0;
  for (const doc of prepared) {
    lengthSum += doc.length;
    for (const token of doc.counts.keys()) df.set(token, (df.get(token) ?? 0) + 1);
  }
  const average = lengthSum / prepared.length || 1;
  const byDoc = new Map(prepared.map((doc) => [doc.id, doc]));
  for (const row of scored) {
    const doc = byDoc.get(row.bm.id);
    if (!doc) continue;
    let boost = 0;
    for (const token of tokens) {
      const tf = doc.counts.get(token) ?? 0;
      if (!tf) continue;
      const seen = df.get(token) ?? 0;
      const idf = Math.log(1 + (prepared.length - seen + 0.5) / (seen + 0.5));
      const denom = tf + K1 * (1 - B + B * (doc.length / average));
      boost += idf * ((tf * (K1 + 1)) / denom);
    }
    row.score += BM25_WEIGHT * boost;
  }
}
