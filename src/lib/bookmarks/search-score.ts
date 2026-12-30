import { TOPIC_LEXICON } from "@/shared";
import { cacheBookmark, type CachedBookmark } from "./search-cache";
import { typoCandidates } from "./search-typo";
import { containsPhrase, topicTermMatches } from "./search-phrases";
import { topicKey } from "./topic-catalog";
import { tokenizeQuery } from "./search-query";
import { ENGLISH_ONLY, type DateRange } from "./search-temporal";
import type { ManagerBookmark } from "./search";

const WEIGHT = {
  title: 6,
  note: 5,
  tags: 5,
  host: 4,
  folder: 2,
  url: 1,
  pageMeta: 1,
  context: 0.5,
} as const;

/** A hit on another name for the same thing, versus the word itself. */
const ALTERNATE_WEIGHT = 2;

/** Every row found only through an alternate ranks below every literal match. */
const ALTERNATE_ROW_PENALTY = 0.4;

/**
 * The other names for one query word.
 *
 * Read from `TOPIC_LEXICON`, which has always known that react/reactjs/jsx/redux
 * are one subject and javascript/ecmascript/es6 are another — and which this
 * file, alone in the feature, never imported. That omission is why a decade-old
 * library with folders called "ES6", "Angular" and "Angular2" cannot be searched
 * for "javascript" or "angularjs".
 *
 * Synchronous, offline, and local: it is a table already in the bundle.
 *
 * Deliberately NOT the shared `tokenize()`. This file refuses it for the reason
 * its own header gives — it drops one-character and stop words, which once
 * (while it was also ASCII-only) silently broadened queries like "react 旅行".
 * Lexicon keywords are looked up as written, lowercased, so the query
 * tokenizer stays the only thing that decides what a query word is.
 */
function alternatesFor(token: string): readonly string[] {
  ALTERNATES ??= buildAlternates();
  return ALTERNATES.get(token) ?? EMPTY;
}

const EMPTY: readonly string[] = [];

/**
 * token → the other keywords of whatever subject names it. Built once.
 *
 * KEYED THROUGH `tokenizeQuery`, not on the raw keyword. The query tokenizer
 * singularises, so a user typing "angularjs" arrives here as "angularj" and a
 * map keyed on the literal keyword misses every time — which is exactly how the
 * first version of this failed, silently, on the one word the library's own
 * folder names invite. Running each keyword through the same tokenizer keeps
 * the two sides speaking one language, and keeps that language the query
 * tokenizer's, which is the rule this file's header sets.
 *
 * The VALUES stay the raw keywords: they are matched against field text with
 * `indexOf`, where "angular2" has to survive intact.
 */
let ALTERNATES: ReadonlyMap<string, readonly string[]> | null = null;

/**
 * Built on first query, not at module load.
 *
 * It runs each lexicon keyword through `tokenizeQuery`, which reads constants
 * declared further down this file — evaluating that eagerly is a temporal dead
 * zone, and the failure is a `ReferenceError` at import time that takes the
 * whole module out. Lazy also means a session that never searches never pays
 * for the table.
 */
function buildAlternates(): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, string[]>();
  for (const entry of TOPIC_LEXICON) {
    const words = entry.keywords.map((k) => k.toLowerCase());
    for (const word of words) {
      // English only, whatever the interface language: the table is built
      // once per session, and a keyword must not drop out of it because it
      // happens to be a function word in the language the user browses in.
      const keys = tokenizeQuery(word, ENGLISH_ONLY).required;
      // A multi-word keyword names no single query token; skip rather than
      // index it under a fragment that would over-broaden.
      if (keys.length !== 1) continue;
      const key = keys[0]!;
      // First writer wins, matching `TOPIC_BY_TOKEN`'s tie-break: a keyword
      // claimed by two entries belongs to the earlier, more specific one.
      if (map.has(key)) continue;
      map.set(
        key,
        words.filter((other) => other !== word),
      );
    }
  }
  return map;
}

// A full-token word-boundary/prefix hit is worth more than a mid-word substring.
const BOUNDARY_BONUS = 2;

// Recency is a tie-breaker only: at most this many points, decaying over ~60d.
const RECENCY_MAX = 1.5;

const RECENCY_HALF_LIFE_MS = 1000 * 60 * 60 * 24 * 30;
// 30 days

// A date the user actually named is strong evidence — worth more than one extra
// field hit, so "the react article I saved in spring" puts the spring one on
// top. It is deliberately not worth more than a second matching TOKEN: the
// user's words beat the user's memory of when they saved it.
const TEMPORAL_BOOST = 10;

// Human date memory is fuzzy: "spring" often means "late February". A bookmark
// just outside the window still gets a lift, so an off-by-one-month memory
// costs a rank or two rather than the answer.
const TEMPORAL_NEAR_BOOST = 4;

const TEMPORAL_NEAR_MIN_MS = 3 * 24 * 60 * 60 * 1000;

const TEMPORAL_NEAR_MAX_MS = 45 * 24 * 60 * 60 * 1000;

// --- Scoring ----------------------------------------------------------------

/** Does `needle` appear in `hay` at a word boundary (or as a prefix)? */
function hasBoundaryHit(hay: string, needle: string): boolean {
  let from = 0;
  for (;;) {
    const i = hay.indexOf(needle, from);
    if (i === -1) return false;
    const before = i === 0 ? "" : hay[i - 1]!;
    // Unicode-aware, to match the tokenizer: with an ASCII-only test every
    // Cyrillic and CJK hit looked like a word boundary, so мир inside Кашмир
    // scored as highly as the standalone word. Marks count as part of a word
    // for the same reason: a hit right after a Devanagari vowel sign is mid-word.
    if (i === 0 || !/[\p{L}\p{M}\p{N}]/u.test(before)) return true;
    from = i + 1;
  }
}

/** Score one field for one token: 0 = miss, WEIGHT = substring, +bonus = boundary. */
function scoreField(field: string, token: string, weight: number): number {
  if (!field) return 0;
  const idx = field.indexOf(token);
  if (idx === -1) return 0;
  return weight + (hasBoundaryHit(field, token) ? BOUNDARY_BONUS : 0);
}

/** A small, bounded recency boost so newer saves win ties. */
export function recencyBoost(dateAdded: number, now: number): number {
  if (!dateAdded || dateAdded > now) return RECENCY_MAX;
  const age = now - dateAdded;
  return RECENCY_MAX * Math.pow(0.5, age / RECENCY_HALF_LIFE_MS);
}

/** Full boost inside the window the user named, a partial one just outside it,
 *  and never anything negative — the range ranks, it does not filter. */
function temporalBoost(dateAdded: number, range: DateRange | null): number {
  if (!range || !dateAdded) return 0; // an unknown save date is not evidence either way
  if (dateAdded >= range.start && dateAdded < range.end) return TEMPORAL_BOOST;
  const margin = Math.min(
    TEMPORAL_NEAR_MAX_MS,
    Math.max(TEMPORAL_NEAR_MIN_MS, range.end - range.start),
  );
  const distance = dateAdded < range.start ? range.start - dateAdded : dateAdded - range.end;
  return distance <= margin ? TEMPORAL_NEAR_BOOST : 0;
}

/** Quoted terms must match within one source, in order. They cannot be
 * satisfied by a synonym, typo, adjacent tags or different topic labels. */
export function phraseScore(row: CachedBookmark, phrases: readonly string[]): number {
  let score = 0;
  const { bookmark } = row;
  for (const phrase of phrases) {
    const hit = (value: string) => !!value && containsPhrase(topicKey(value), phrase);
    if (hit(row.title)) score += WEIGHT.title;
    else if (hit(row.note)) score += WEIGHT.note;
    else if (bookmark.tags?.some(hit)) score += WEIGHT.tags;
    else if (hit(row.host)) score += WEIGHT.host;
    else if ((bookmark.folderNames ?? row.folder.split(" / ")).some(hit)) score += WEIGHT.folder;
    else if (hit(row.url)) score += WEIGHT.url;
    else if (hit(row.pageMeta)) score += WEIGHT.pageMeta;
    else if (containsPhrase(bookmark.topicTerms ?? "", phrase) || row.context.split("\n").some(hit))
      score += WEIGHT.context;
    else return 0;
  }
  return score;
}

export function scoreBookmark(
  bm: ManagerBookmark,
  tokens: readonly string[],
  now: number,
  extraTerms: readonly string[] = [],
  range: DateRange | null = null,
  relatedTerms: readonly string[] = [],
  cached: CachedBookmark = cacheBookmark(bm),
  vocabulary: ReadonlySet<string> = new Set(cached.tokens),
  typos: ReadonlyMap<string, readonly string[]> | null = null,
): number {
  const { title, host, folder, url, note, context, tags, pageMeta } = cached;
  // A shared description can supply a missing term, but should not inflate
  // the score of every bookmark that already matches the word directly.
  const contextHit = (term: string) =>
    context ? WEIGHT.context * scoreField(context, term.normalize("NFC"), 1) : 0;

  const anyField = (term: string, weight: number): number =>
    scoreField(title, term, weight) +
    scoreField(host, term, weight) +
    scoreField(note, term, weight) +
    scoreField(tags, term, weight) +
    scoreField(pageMeta, term, weight) +
    scoreField(folder, term, weight) +
    scoreField(url, term, weight);
  const haystack = `${title}\n${host}\n${note}\n${tags}\n${pageMeta}\n${folder}\n${url}`;

  let score = 0;
  let viaAlternate = false;
  let missed = false;
  for (const token of tokens) {
    const hit = haystack.includes(token) ? anyField(token, 1) : 0;
    if (hit > 0) {
      score +=
        scoreField(title, token, WEIGHT.title) +
        scoreField(host, token, WEIGHT.host) +
        scoreField(note, token, WEIGHT.note) +
        scoreField(tags, token, WEIGHT.tags) +
        scoreField(pageMeta, token, WEIGHT.pageMeta) +
        scoreField(folder, token, WEIGHT.folder) +
        scoreField(url, token, WEIGHT.url);
      continue;
    }

    const inherited = contextHit(token);
    if (inherited) {
      score += inherited;
      continue;
    }

    // Read the fresh projection on each query. Topics are search evidence
    // only and do not alter vocabulary, typo candidates or BM25 frequencies.
    if (bm.topicTerms && topicTermMatches(bm.topicTerms, token)) {
      score += WEIGHT.context;
      continue;
    }

    // The literal word is nowhere. Before excluding the bookmark, try the other
    // names for the same thing, then a bounded one-edit neighbour.
    let best = 0;
    for (const alt of alternatesFor(token)) {
      // Alternates score strictly below a literal hit, so a page that really
      // says "javascript" always outranks one that only says "es6".
      best = Math.max(best, anyField(alt, ALTERNATE_WEIGHT) || contextHit(alt));
    }
    if (best === 0) {
      const candidates =
        typos?.get(token) ?? typoCandidates(token, vocabulary.size ? vocabulary : cached.tokens);
      for (const typo of candidates) {
        if (!haystack.includes(typo) && !(context && context.includes(typo))) continue;
        best = Math.max(best, anyField(typo, ALTERNATE_WEIGHT) || contextHit(typo));
      }
    }
    if (best === 0) {
      missed = true;
      continue;
    }
    score += best;
    viaAlternate = true;
  }

  if (missed) {
    // One related term naming the row lets it in, once per row rather than
    // once per missing token. Match at the start of a visible word, never
    // inside one and never in the URL.
    let related = 0;
    for (const term of relatedTerms) {
      let hit = 0;
      for (const field of [title, host, note, tags, pageMeta, folder]) {
        if (field && hasBoundaryHit(field, term)) hit += ALTERNATE_WEIGHT + BOUNDARY_BONUS;
      }
      related = Math.max(related, hit);
    }
    if (related === 0) return 0;
    score += related;
    viaAlternate = true;
  }

  for (const term of extraTerms) {
    // Synonyms only sweeten title/host hits — kept low so they never dominate.
    score += scoreField(title, term, 1) + scoreField(host, term, 1);
  }

  // A row found only through another name is ranked below every literal match,
  // whatever its field weights added up to. Being found at all is the win; being
  // found ABOVE the page that actually says the word would be a regression.
  if (viaAlternate) score *= ALTERNATE_ROW_PENALTY;

  return score + recencyBoost(bm.dateAdded, now) + temporalBoost(bm.dateAdded, range);
}
