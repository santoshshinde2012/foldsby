import { bookmarkSearchCache, type CachedBookmark } from "./search-cache";
import { QUERY_LIMITS } from "./search-limits";
import { containsPhrase, extractPhrases } from "./search-phrases";
import { tokenizeQuery } from "./search-query";
import { phraseScore, recencyBoost, scoreBookmark } from "./search-score";
import { activeQueryLanguage, parseTemporalQuery } from "./search-temporal";
import { typoCandidates } from "./search-typo";
import { hasAddressScheme, searchedHost, webAddressPrefix } from "./search-url";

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
// folder / url / note / tags / page metadata / folder context / local topics) — AND semantics, so "react hooks" doesn't surface a generic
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
  unmodifiable?: chrome.bookmarks.BookmarkTreeNode["unmodifiable"];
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
  /** Original path components. A Chrome folder name can itself include " / ". */
  folderNames?: readonly string[];
  /** Optional user-authored reason or excerpt, stored only for opted-in sources. */
  note?: string;
  /** User tags stored encrypted with the bookmark. */
  tags?: string[];
  /** Opt-in declared page description and keywords captured at save time. */
  pageMeta?: string;
  /** Searchable descriptions from this folder and its ancestors. */
  folderContext?: string;
  /** Only sanitized title, hostname and explicit tag evidence may inform folder names. */
  namingTopicNames?: string[];
  /** Explicit evidence on this link, excluding the folder and broader topics. */
  directTopicNames?: string[];
  /** Canonical topics, including folder evidence and broader topics. */
  topicNames?: string[];
  /** Inferred from built-in vocabulary, never counted as explicit user labels. */
  suggestedKeywords?: string[];
  /** Normalized topic labels and aliases, one phrase per line. Never persisted. */
  topicTerms?: string;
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

// An exact collection can be a native ancestor or a whole context phrase.
// Standard queries can still match titles, synonyms and typos.
export const COLLECTION_PREFIX = "collection:";
export function isAddressQuery(query: string): boolean {
  const trimmed = query.trim();
  return !trimmed.toLowerCase().startsWith(COLLECTION_PREFIX) && hasAddressScheme(trimmed);
}

function normalizedLabel(value: string) {
  return value.normalize("NFC").trim().toLowerCase().replace(/\s+/gu, " ");
}

export function hasCollectionFolder(bm: ManagerBookmark, label: string): boolean {
  const term = normalizedLabel(label);
  return (bm.folderNames ?? [bm.folderName]).some((name) => normalizedLabel(name) === term);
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
  const trimmed = query.trim().slice(0, QUERY_LIMITS.MAX_QUERY_CHARS);

  const exact = trimmed.slice(0, COLLECTION_PREFIX.length).toLowerCase() === COLLECTION_PREFIX;
  if (!trimmed || exact) {
    const term = normalizedLabel(trimmed.slice(COLLECTION_PREFIX.length));
    if (exact && !term) return [];
    const matches = exact
      ? items.filter(
          (bm) =>
            hasCollectionFolder(bm, term) ||
            bm.folderContext?.split(/[,，،、;\n]/u).some((part) => normalizedLabel(part) === term),
        )
      : [...items];
    const ranked = matches
      .sort((a, b) => b.dateAdded - a.dateAdded)
      .map((bm) => ({ bm, score: recencyBoost(bm.dateAdded, now) }));
    return opts.limit ? ranked.slice(0, opts.limit) : ranked;
  }

  const address = webAddressPrefix(trimmed);
  if (address) {
    // Explicit URLs use case-sensitive paths. Never split one address into
    // words that an unrelated title, query string or site could satisfy.
    const ranked: ScoredBookmark[] = [];
    for (const bm of items) {
      const sameAddress = bm.url === trimmed || bm.url === address;
      if (!sameAddress && !bm.url.startsWith(address)) continue;
      ranked.push({ bm, score: (sameAddress ? 2 : 0) + recencyBoost(bm.dateAdded, now) });
    }
    ranked.sort((a, b) => b.score - a.score || b.bm.dateAdded - a.bm.dateAdded);
    return opts.limit ? ranked.slice(0, opts.limit) : ranked;
  }

  // One reading of the interface language for both stages, so a date phrase
  // and the filler around it are judged by the same table.
  const language = activeQueryLanguage();
  const host = searchedHost(trimmed);
  // Keep the original text searchable, including non-ASCII names whose
  // DNS representation differs from the title or tag a user remembers.
  const { text, phrases } = extractPhrases(trimmed.normalize("NFC"));
  const temporal = parseTemporalQuery(text, now, language);
  const { required, soft } = tokenizeQuery(temporal.text, language);

  // Exact phrases gate separately and share the plain query's token budget.
  // A date alone ranks every bookmark. Otherwise a filler-only query still
  // searches that word, and punctuation cannot silently match everything.
  let tokens = required;
  if (phrases.length) tokens = required.slice(0, QUERY_LIMITS.MAX_TOKENS - phrases.length);
  else if (!required.length && !temporal.range)
    tokens = soft.length ? soft : [trimmed.toLowerCase()];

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
    const quoted = phrases.length ? phraseScore(row, phrases) : 0;
    if (phrases.length && !quoted) continue;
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
    if (score > 0) scored.push({ bm: row.bookmark, score: score + quoted });
    else if (host && row.host === host)
      scored.push({ bm: row.bookmark, score: recencyBoost(row.bookmark.dateAdded, now) });
  }
  if (scored.length > 1 && tokens.length)
    rerankWithContext(scored, cached, tokens, bookmarkSearchCache.libraryStats(cached));
  if (scored.length > 1 && (host || (tokens.length && !temporal.range)))
    promoteDirectMatches(scored, normalizedLabel(trimmed), host);
  scored.sort((a, b) => b.score - a.score || b.bm.dateAdded - a.bm.dateAdded);
  return opts.limit ? scored.slice(0, opts.limit) : scored;
}

/** Keep BM25 within each tier. A repeated term in a path or note should
 * never outrank the actual host or a selected heading. A dotted identifier
 * in one field (Node.js) also beats its fragments scattered across fields. */
function promoteDirectMatches(rows: ScoredBookmark[], text: string, host: string): void {
  const ceiling = 1 + rows.reduce((max, row) => Math.max(max, row.score), 0);
  for (const row of rows) {
    const { bm } = row;
    const title = normalizedLabel(bm.title);
    if (host && bm.host === host) row.score += 3 * ceiling;
    else if (title === text) row.score += 2 * ceiling;
    else if (
      host &&
      (containsPhrase(title, text) ||
        containsPhrase(normalizedLabel(bm.folderPath), text) ||
        bm.tags?.some((tag) => containsPhrase(normalizedLabel(tag), text)))
    )
      row.score += ceiling;
  }
}

const BM25_WEIGHT = 5.5;
const K1 = 1.2;
const B = 0.75;

/** BM25 rerank using library-wide document frequency, real term frequency,
 *  and length normalization. It only reorders bookmarks that already matched. */
function rerankWithContext(
  scored: ScoredBookmark[],
  cached: readonly CachedBookmark[],
  tokens: readonly string[],
  stats: { df: ReadonlyMap<string, number>; averageLength: number; corpus: number },
): void {
  const byId = new Map(cached.map((row) => [row.bookmark.id, row]));
  for (const row of scored) {
    const doc = byId.get(row.bm.id);
    if (!doc) continue;
    let boost = 0;
    for (const token of tokens) {
      const tf = doc.tf.get(token) ?? 0;
      if (!tf) continue;
      const seen = stats.df.get(token) ?? 0;
      const idf = Math.log(1 + (stats.corpus - seen + 0.5) / (seen + 0.5));
      const denom = tf + K1 * (1 - B + B * ((doc.length || 1) / stats.averageLength));
      boost += idf * ((tf * (K1 + 1)) / denom);
    }
    row.score += BM25_WEIGHT * boost;
  }
}
