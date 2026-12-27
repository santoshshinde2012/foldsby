import { TOPIC_LEXICON, hasUnspacedScript, segmentUnspaced, type LanguageId } from "@/shared";
import { t as translate } from "@/i18n";
import {
  SEARCH_LEXICONS,
  activeSearchLocale,
  monthNames,
  type RelativeWindow,
  type Season,
  type SearchLexicon,
} from "./search-lexicon";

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
// Matching model: every required token must hit somewhere (title / host /
// folder / url / note / folder context) — AND semantics, so "react hooks" doesn't surface a generic
// React page. Each hit is weighted by field (title > note > host > folder > url > context) with a
// word-boundary/prefix bonus; the date range, the soft terms and a gentle
// recency nudge then order the survivors. Nothing but a required token can
// exclude a bookmark, which is the rule that keeps a mis-read date from hiding
// the answer.
//
// Both reading stages speak English AND the interface language: English always,
// and the interface language's dates and function words from
// lib/bookmarks/search-lexicon.ts, chosen per query (see `activeQueryLanguage`).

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
  /** Searchable descriptions from this folder and its ancestors. */
  folderContext?: string;
  /** chrome.bookmarks dateAdded (ms epoch); 0 when unknown. */
  dateAdded: number;
}

interface ScoredBookmark {
  bm: ManagerBookmark;
  score: number;
}

/** Per-query bounds. BOOKMARK_LIMITS in shared/bookmarks.ts bounds what we
 *  PERSIST; these bound the work one keystroke can ask for, because search runs
 *  on every input event over the user's entire library. A 40KB paste into the
 *  search box must not turn into 40,000 substring scans per bookmark. */
export const QUERY_LIMITS = {
  /** Longest query we look at. Beyond this the tail cannot change the ranking. */
  MAX_QUERY_CHARS: 200,
  /** Most terms we'll AND together. */
  MAX_TOKENS: 24,
  /** Most non-gating terms (filler + temporal leftovers + AI synonyms). */
  MAX_SOFT_TERMS: 16,
  /** Largest N we honour in "N days/weeks/months/years ago" and "in the last
   *  N days"; a bigger number is clamped to this, never refused. */
  MAX_AGO_UNITS: 120,
} as const;

const WEIGHT = { title: 6, note: 5, host: 4, folder: 2, url: 1, context: 0.5 } as const;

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
 * Synchronous, offline, no model, no network: it is a table already in the
 * bundle. That matters more than it sounds, because the model reaches roughly
 * 10% of users on any given day and this reaches all of them.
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

// Schemes we refuse to open programmatically. `javascript:`/`data:` bookmarklets
// would execute in whatever context opens them; from the privileged extension
// page (or a fresh tab) that's a needless risk, and a bookmarklet can only do
// anything useful in the target *page* anyway — so we never auto-run them.
const UNSAFE_OPEN_SCHEMES = new Set(["javascript", "data", "vbscript"]);

/** Match the browser's URL parser, which strips ASCII tabs/newlines and leading
 * C0 controls before recognizing a scheme. A raw-text regex can approve a
 * javascript: bookmark that navigation subsequently normalizes and executes. */
function bookmarkScheme(url: string): string | null {
  if (typeof url !== "string" || !url) return null;
  try {
    return new URL(url).protocol.slice(0, -1);
  } catch {
    return null;
  }
}

/** Whether a bookmark URL is safe to open programmatically (Enter / popup /
 *  "open in new tab"). Plain anchor clicks are additionally guarded by the
 *  page CSP; this gates the JS-driven open paths. */
export function isSafeBookmarkUrl(url: string): boolean {
  const scheme = bookmarkScheme(url);
  return scheme !== null && !UNSAFE_OPEN_SCHEMES.has(scheme);
}

/**
 * Why this URL will not be opened — one short phrase, or null when it will.
 *
 * Beside the predicate, because it answers about the same rule and the two must
 * not disagree. The popup used to label every refusal "Bookmarklet — open it
 * from the bookmarks bar", which is true of `javascript:` and wrong twice over
 * for the other two schemes: a `data:` bookmark is not a bookmarklet, and the
 * advice does not work either, since Chrome blocks a top-level `data:`
 * navigation from the bookmarks bar as well.
 */
export function unopenableReason(url: string): string | null {
  if (isSafeBookmarkUrl(url)) return null;
  const scheme = bookmarkScheme(url);
  if (scheme === "javascript") return translate("common_bookmark_unopenable_bookmarklet");
  if (scheme === "data" || scheme === "vbscript") {
    return translate("common_bookmark_unopenable_blocked", { scheme });
  }
  return translate("common_bookmark_unopenable_no_address");
}

/** Strip protocol/www and lowercase a URL's host for matching + display. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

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
interface QueryTerms {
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

// --- Temporal queries -------------------------------------------------------

/** A half-open window, [start, end). */
export interface DateRange {
  start: number;
  end: number;
}

/** What {@link parseTemporalQuery} made of a query. */
interface TemporalQuery {
  /** The query with the date expression removed, ready for tokenizeQuery. */
  text: string;
  /** The window the expression named, or null when there was no date in it. */
  range: DateRange | null;
  /** The matched phrase verbatim ("in spring"), so a caller can show what it
   *  understood. Null when nothing matched. */
  phrase: string | null;
  /** Words lifted out that could equally have been content — "spring",
   *  "march", "2024" — handed back as soft terms so a query that we read as a
   *  date still finds the Spring Boot page if that is what the user meant. */
  softTerms: string[];
}

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// Calendar arithmetic goes through Date, never through arithmetic on epoch ms:
// adding 7 * DAY_MS across a DST boundary lands an hour off and can slip a week
// boundary into the wrong day.
function addDays(t: number, n: number): number {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

function addMonths(t: number, n: number): number {
  const d = new Date(t);
  d.setMonth(d.getMonth() + n);
  return d.getTime();
}

/** Monday-based, because "last week" in a re-finding query means the working
 *  week the user remembers, and Monday is the majority convention. */
function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t));
  const offset = (d.getDay() + 6) % 7;
  return addDays(d.getTime(), -offset);
}

function monthsRange(year: number, month: number, count: number): DateRange {
  // Date normalizes out-of-range months, so month -1 and month 12 are fine.
  return {
    start: new Date(year, month, 1).getTime(),
    end: new Date(year, month + count, 1).getTime(),
  };
}

function yearRange(year: number): DateRange {
  return monthsRange(year, 0, 12);
}

function dayRange(t: number): DateRange {
  const start = startOfDay(t);
  return { start, end: addDays(start, 1) };
}

function weekRange(t: number): DateRange {
  const start = startOfWeek(t);
  return { start, end: addDays(start, 7) };
}

/** Bookmarks can only have been saved in the past, so a bare month or season
 *  names the most recent one that has already started: asked in August 2026,
 *  "in march" is March 2026; asked in February 2026 it is March 2025.
 *  `preferPrevious` is for "last march", which while March is still running
 *  means the one before this one, not the one we are standing in.
 *
 *  The two shifts are independent, which matters for a year-crossing season:
 *  asked in January 2026, this calendar year's winter (Dec 2026) has not begun,
 *  so "in winter" is the Dec 2025 one we are inside — and "last winter" must
 *  then step back from THAT, to Dec 2024, rather than land on it. */
function mostRecentPeriod(
  now: number,
  startMonth: number,
  months: number,
  preferPrevious: boolean,
): DateRange {
  const year = new Date(now).getFullYear();
  const baseYear = monthsRange(year, startMonth, months).start <= now ? year : year - 1;
  const base = monthsRange(baseYear, startMonth, months);
  // Only step back again while the period we landed on is still running: in
  // August, "last march" is March this year, already over.
  if (preferPrevious && base.end > now) return monthsRange(baseYear - 1, startMonth, months);
  return base;
}

const MONTH_BY_NAME: Readonly<Record<string, number>> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sept: 8,
  sep: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

// Northern-hemisphere meteorological seasons. A three-month window is coarse,
// which is the point: nobody who says "spring" means a fortnight. Six months
// on in the southern hemisphere — see `seasonStart` and search-lexicon.ts for
// when a locale counts as southern.
const SEASON_START_MONTH: Readonly<Record<Season, number>> = {
  spring: 2,
  summer: 5,
  autumn: 8,
  winter: 11,
};

/** The English season words, by season. */
const ENGLISH_SEASON: Readonly<Record<string, Season>> = {
  spring: "spring",
  summer: "summer",
  fall: "autumn",
  autumn: "autumn",
  winter: "winter",
};

/** The month a season starts in, for the hemisphere the user is in. */
function seasonStart(season: Season, southern: boolean): number {
  return (SEASON_START_MONTH[season] + (southern ? 6 : 0)) % 12;
}

const COUNT_WORDS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

// Long names first so "march" is never matched as "mar"; "an" before "a".
const MONTHS_RE =
  "january|february|march|april|june|july|august|september|october|november|december|may|" +
  "jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec";

const SEASONS_RE = "spring|summer|fall|autumn|winter";

const COUNT_RE = "\\d{1,3}|an|a|one|two|three|four|five|six|seven|eight|nine|ten";

// The adjacency requirement that keeps "Spring Boot tutorial", "March release
// notes" and "2024 tax forms" out of the date parser: a bare month/season/year
// is content until a preposition or modifier says otherwise. "on" and "of" are
// NOT prepositions here — "notes on spring boot" and "the fall of Rome" are the
// exact phrasings they would break.
const PREP_RE = "back\\s+in|in|during|from|around|since";

const MOD_RE = "last|past|this";

type ResolvedTemporal = { range: DateRange; soft?: string };

interface TemporalPattern {
  re: RegExp;
  /** Null rejects this match (it is content, not a date) and scanning continues.
   *  `southern` turns the seasons round; nothing else reads it. */
  resolve(m: RegExpExecArray, now: number, southern: boolean): ResolvedTemporal | null;
}

function parseCount(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = /^\d+$/.test(raw) ? Number(raw) : COUNT_WORDS[raw];
  if (!n || n < 1) return null;
  // Clamp rather than reject. "in the last 200 days" is unmistakably a date, and
  // rejecting it falls through to "this is content" — which REQUIRES the tokens
  // last/200/days and so returns nothing, exactly where the user asked for the
  // widest window. Capping costs a little precision at the far end of a range
  // that is only ever a ranking boost.
  return Math.min(n, QUERY_LIMITS.MAX_AGO_UNITS);
}

function plausibleYear(raw: string | undefined): number | null {
  if (!raw) return null;
  const y = Number(raw);
  return y >= 1990 && y <= 2100 ? y : null;
}

/** "since march" means march-until-now, not the month of March. */
function untilNow(range: DateRange, now: number): DateRange {
  return { start: range.start, end: addDays(startOfDay(now), 1) };
}

// Ordered specific → general. Every match is scanned; the leftmost accepted one
// wins, longest first on a tie, so "in the last 3 months" beats "last month".
const TEMPORAL_PATTERNS: readonly TemporalPattern[] = [
  {
    // "in the last 3 months", "past two weeks" — a rolling window ending today.
    re: new RegExp(
      `\\b(?:in\\s+)?(?:the\\s+)?(?:last|past)\\s+(${COUNT_RE})\\s+(day|week|month|year)s?\\b`,
      "g",
    ),
    resolve(m, now) {
      const n = parseCount(m[1]);
      if (n === null) return null;
      const today = startOfDay(now);
      const end = addDays(today, 1);
      const unit = m[2];
      const start =
        unit === "day"
          ? addDays(today, -n)
          : unit === "week"
            ? addDays(today, -7 * n)
            : unit === "month"
              ? addMonths(today, -n)
              : addMonths(today, -12 * n);
      return { range: { start, end } };
    },
  },
  {
    // "3 days ago", "a month ago" — the single day/week/month/year back there.
    re: new RegExp(`\\b(${COUNT_RE})\\s+(day|week|month|year)s?\\s+ago\\b`, "g"),
    resolve(m, now) {
      const n = parseCount(m[1]);
      if (n === null) return null;
      const today = startOfDay(now);
      const d = new Date(now);
      switch (m[2]) {
        case "day":
          return { range: dayRange(addDays(today, -n)) };
        case "week":
          return { range: weekRange(addDays(today, -7 * n)) };
        case "month":
          return { range: monthsRange(d.getFullYear(), d.getMonth() - n, 1) };
        default:
          return { range: yearRange(d.getFullYear() - n) };
      }
    },
  },
  {
    // "last week", "this month", "in the past year".
    re: new RegExp(`\\b(?:in\\s+)?(?:the\\s+)?(${MOD_RE})\\s+(week|month|year)\\b`, "g"),
    resolve(m, now) {
      const unit = m[2];
      // "last year" is the calendar year before this one; "in the PAST year" is
      // the twelve months behind us. They are different windows and people mean
      // the difference — a bookmark saved last month is in one and not the other.
      if (m[1] === "past") {
        const today = startOfDay(now);
        const start =
          unit === "week" ? addDays(today, -7) : addMonths(today, unit === "month" ? -1 : -12);
        return { range: { start, end: addDays(today, 1) } };
      }
      const previous = m[1] !== "this";
      const d = new Date(now);
      switch (unit) {
        case "week": {
          const current = weekRange(now);
          return {
            range: previous ? { start: addDays(current.start, -7), end: current.start } : current,
          };
        }
        case "month":
          return { range: monthsRange(d.getFullYear(), d.getMonth() - (previous ? 1 : 0), 1) };
        default:
          return { range: yearRange(d.getFullYear() - (previous ? 1 : 0)) };
      }
    },
  },
  {
    // These two need no preposition, but they ARE ordinary words ("Today" is a
    // TV show and a domain), so they come back as soft terms too.
    re: /\b(yesterday|today)\b/g,
    resolve(m, now) {
      const today = startOfDay(now);
      return {
        range: m[1] === "today" ? dayRange(today) : dayRange(addDays(today, -1)),
        soft: m[1],
      };
    },
  },
  {
    // "in march", "last March", "from March 2024", "since march".
    re: new RegExp(
      `\\b(?:(${PREP_RE})\\s+)?(?:(${MOD_RE})\\s+)?(${MONTHS_RE})\\b(?:\\s+(?:of\\s+)?(\\d{4}))?`,
      "g",
    ),
    resolve(m, now) {
      const [, prep, mod, name = "", yearRaw] = m;
      const year = plausibleYear(yearRaw);
      if (yearRaw && year === null) return null;
      if (!prep && !mod && year === null) return null; // "March release notes"
      // "this may be the one" is a modal verb. "last may" is a month, so only
      // the bare-modifier form of May is refused.
      if (name === "may" && !prep && year === null && mod === "this") return null;
      const month = MONTH_BY_NAME[name] ?? 0;
      const base =
        year !== null
          ? monthsRange(year, month, 1)
          : mostRecentPeriod(now, month, 1, mod === "last" || mod === "past");
      return { range: prep === "since" ? untilNow(base, now) : base, soft: name };
    },
  },
  {
    // "in spring", "last summer", "in the fall of 2024".
    re: new RegExp(
      `\\b(?:(${PREP_RE})\\s+)?(?:the\\s+)?(?:(${MOD_RE})\\s+)?(${SEASONS_RE})\\b(?:\\s+(?:of\\s+)?(\\d{4}))?`,
      "g",
    ),
    resolve(m, now, southern) {
      const [, prep, mod, name = "", yearRaw] = m;
      const year = plausibleYear(yearRaw);
      if (yearRaw && year === null) return null;
      if (!prep && !mod && year === null) return null; // "Spring Boot tutorial"
      const month = seasonStart(ENGLISH_SEASON[name] ?? "spring", southern);
      const base =
        year !== null
          ? monthsRange(year, month, 3)
          : mostRecentPeriod(now, month, 3, mod === "last" || mod === "past");
      return { range: prep === "since" ? untilNow(base, now) : base, soft: name };
    },
  },
  {
    // "in 2024", "back in 2019" — but never a bare "2024 tax forms".
    re: new RegExp(`\\b(${PREP_RE})\\s+(\\d{4})\\b`, "g"),
    resolve(m, now) {
      const year = plausibleYear(m[2]);
      if (year === null) return null;
      const base = yearRange(year);
      return { range: m[1] === "since" ? untilNow(base, now) : base, soft: m[2] };
    },
  },
];

/**
 * Lift a date expression out of a query.
 *
 * "the react article I saved in spring" used to be one of the worst things a
 * user could type. `tokenize()` made `spring` a REQUIRED token, so the query
 * either matched nothing or matched the Java Spring folder — the most natural
 * phrasing for re-finding something was the one guaranteed to fail. So the date
 * comes out of the token list and becomes a RANKING signal instead.
 *
 * Two rules make that safe. The window is only ever a boost (see
 * `scoreBookmark`), because a wrong guess about which month the user meant must
 * cost a rank, not the answer. And a bare month, season or year is treated as
 * content unless a preposition or modifier sits next to it, because "Spring
 * Boot tutorial" and "2024 tax forms" are overwhelmingly more common than the
 * date reading — with the lifted word handed back as a soft term when the two
 * readings genuinely compete.
 *
 * Only the first expression is lifted: a query with two dates in it is not a
 * thing people type, and a second pass is a second chance to eat a real word.
 *
 * `now` is a parameter, not `Date.now()`, so every case here is testable.
 */
export function parseTemporalQuery(
  query: string,
  now: number,
  language: QueryLanguage = activeQueryLanguage(),
): TemporalQuery {
  const text = query.slice(0, QUERY_LIMITS.MAX_QUERY_CHARS).toLowerCase();
  let best: { index: number; length: number; hit: ResolvedTemporal } | null = null;

  // English first, then the interface language's — the leftmost reading wins
  // whichever table it came from, the longer one on a tie, exactly as within
  // the English patterns alone.
  for (const pattern of [...TEMPORAL_PATTERNS, ...language.patterns]) {
    pattern.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.re.exec(text)) !== null) {
      if (m[0].length === 0) break; // a zero-width match would spin forever
      const hit = pattern.resolve(m, now, language.southern);
      if (!hit) continue; // rejected as content — keep looking further along
      const better =
        !best || m.index < best.index || (m.index === best.index && m[0].length > best.length);
      if (better) best = { index: m.index, length: m[0].length, hit };
      break;
    }
  }

  if (!best) return { text, range: null, phrase: null, softTerms: [] };

  const rest = `${text.slice(0, best.index)} ${text.slice(best.index + best.length)}`;
  return {
    text: rest.replace(/\s+/g, " ").trim(),
    range: best.hit.range,
    phrase: text.slice(best.index, best.index + best.length),
    softTerms: best.hit.soft ? [best.hit.soft] : [],
  };
}

// --- The interface language ------------------------------------------------

/**
 * What one interface language adds to the English reading of a query: its
 * function words, its date phrases, and which way its seasons face.
 *
 * Compiled from a search-lexicon.ts table once per language and cached — the
 * per-keystroke cost is a Map lookup.
 */
export interface QueryLanguage {
  /** Function words beyond the English FILLER_WORDS: soft, never required. */
  readonly filler: ReadonlySet<string>;
  /** Date patterns beyond the English TEMPORAL_PATTERNS. */
  readonly patterns: readonly TemporalPattern[];
  /** Southern-hemisphere seasons — for the English season words too. */
  readonly southern: boolean;
}

const ENGLISH_ONLY: QueryLanguage = { filler: new Set(), patterns: [], southern: false };

const COMPILED_LANGUAGES = new Map<string, QueryLanguage>();

/** The reading for one language and hemisphere. English adds nothing to the
 *  patterns this file already has; it is only ever a hemisphere. */
export function queryLanguageFor(language: LanguageId, southern = false): QueryLanguage {
  const key = `${language}:${southern ? "S" : "N"}`;
  let compiled = COMPILED_LANGUAGES.get(key);
  if (!compiled) {
    compiled =
      language === "en"
        ? { ...ENGLISH_ONLY, southern }
        : compileLanguage(SEARCH_LEXICONS[language], southern);
    COMPILED_LANGUAGES.set(key, compiled);
  }
  return compiled;
}

/** The reading for the interface language the user is looking at now. Asked
 *  per query rather than once, so the answer is whatever Chrome serves. */
export function activeQueryLanguage(): QueryLanguage {
  const { language, southern } = activeSearchLocale();
  return queryLanguageFor(language, southern);
}

/** "last" (the previous one), "this", or an explicit calendar year's. */
type Modifier = "last" | "this" | "lastYear" | "thisYear";

const LETTER = "\\p{L}\\p{M}\\p{N}";

const ANY_DIGIT = "[0-9\\uFF10-\\uFF19]";

/** "３" → 3: a Japanese keyboard types full-width digits as often as not. */
const digitsOf = (raw: string): number =>
  Number(raw.replace(/[\uFF10-\uFF19]/g, (d) => String(d.charCodeAt(0) - 0xff10)));

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Compare a phrase as typed with one from a table: case, Unicode form and
 *  the run of spaces inside it must not matter. */
const phraseKey = (s: string): string =>
  s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** One regex alternation over `list`, longest first so "la semaine dernière"
 *  is tried before "semaine dernière", with any inner space matching any run. */
function alternation(list: readonly string[] | undefined): string {
  const keys = [...new Set((list ?? []).map(phraseKey).filter(Boolean))];
  keys.sort((a, b) => b.length - a.length);
  return keys.map((k) => escapeRegExp(k).replace(/ /g, "\\s+")).join("|");
}

/** An optional `(?<group>alternation)` followed by `sep`, or nothing at all
 *  when the table has no words for it. */
function optionalGroup(group: string, list: readonly string[] | undefined, sep: string): string {
  const alt = alternation(list);
  return alt ? `(?:(?<${group}>${alt})${sep})?` : "";
}

function lookup<T extends string>(
  table: Partial<Record<T, readonly string[] | undefined>>,
): Map<string, T> {
  const out = new Map<string, T>();
  for (const [kind, words] of Object.entries(table) as [T, readonly string[] | undefined][]) {
    for (const word of words ?? []) out.set(phraseKey(word), kind);
  }
  return out;
}

function relativeRange(kind: RelativeWindow, now: number): DateRange {
  const today = startOfDay(now);
  const d = new Date(now);
  switch (kind) {
    case "today":
      return dayRange(today);
    case "yesterday":
      return dayRange(addDays(today, -1));
    case "thisWeek":
      return weekRange(now);
    case "lastWeek": {
      const current = weekRange(now);
      return { start: addDays(current.start, -7), end: current.start };
    }
    case "thisMonth":
      return monthsRange(d.getFullYear(), d.getMonth(), 1);
    case "lastMonth":
      return monthsRange(d.getFullYear(), d.getMonth() - 1, 1);
    case "thisYear":
      return yearRange(d.getFullYear());
    case "lastYear":
      return yearRange(d.getFullYear() - 1);
  }
}

/** A month or season window from its start month, with the same rules the
 *  English patterns follow — plus the explicit calendar years (去年の春) that
 *  English has no single word for. */
function namedRange(
  start: number,
  months: number,
  mod: Modifier | undefined,
  year: number | null,
  since: boolean,
  now: number,
): DateRange {
  const current = new Date(now).getFullYear();
  const base =
    year !== null
      ? monthsRange(year, start, months)
      : mod === "lastYear"
        ? monthsRange(current - 1, start, months)
        : mod === "thisYear"
          ? monthsRange(current, start, months)
          : mostRecentPeriod(now, start, months, mod === "last");
  return since ? untilNow(base, now) : base;
}

/**
 * Turn one language's table into patterns of the same shape as the English
 * ones, with the same rule at their heart: a bare month or season is CONTENT
 * ("Frühling Rezepte", "Printemps des poètes") until a marker beside it — a
 * preposition, a modifier, a year, a case form that already means "in" —
 * says it is a date. Only Chinese, Japanese and Korean month names, which are
 * literally "month three", are dates on their own.
 */
function compileLanguage(lex: SearchLexicon, southern: boolean): QueryLanguage {
  const unspaced = lex.words === "unspaced";
  // Where a phrase may begin and end. Korean attaches particles to the word
  // before them ("지난주에"), so it is bounded at the start only.
  const lead = unspaced ? "" : `(?<![${LETTER}])`;
  const tail = lex.words === "spaced" ? `(?![${LETTER}])` : "";
  const gap = lex.words === "spaced" ? "\\s+" : "\\s*";
  // After an elided article or preposition ("l'été", "nell'estate") the next
  // word follows with no space at all.
  const join = `(?:(?<=['’])\\s*|${gap})`;

  const markerIn = lookup({ in: lex.before.in, since: lex.before.since });
  const postIn = lookup({ in: lex.after.in, since: lex.after.since });
  const modBefore = lookup<Modifier>({
    last: lex.before.last,
    this: lex.before.this,
    lastYear: lex.before.lastYear,
    thisYear: lex.before.thisYear,
  });
  const modAfter = lookup<Modifier>({ last: lex.after.last, this: lex.after.this });
  const isSince = (m: RegExpExecArray): boolean =>
    markerIn.get(phraseKey(m.groups?.prep ?? "")) === "since" ||
    postIn.get(phraseKey(m.groups?.post ?? "")) === "since";
  const modifierOf = (m: RegExpExecArray): Modifier | undefined =>
    modBefore.get(phraseKey(m.groups?.mb ?? "")) ?? modAfter.get(phraseKey(m.groups?.ma ?? ""));
  const yearOf = (m: RegExpExecArray): { year: number | null; refused: boolean } => {
    const raw = m.groups?.year ?? m.groups?.yb;
    const year = plausibleYear(raw);
    return { year, refused: Boolean(raw) && year === null };
  };

  const suffix = (s: string | undefined): string => (s ? escapeRegExp(s) : "");
  const yearFirst = lex.yearSuffix
    ? `(?:(?<yb>\\d{4})\\s*${suffix(lex.yearSuffix)}\\s*(?:の\\s*)?)?`
    : "";
  const yearJoin = alternation(lex.yearJoin);
  const yearTail = alternation(lex.yearTail);
  const yearAfter = unspaced
    ? ""
    : `(?:${gap}(?:(?:${yearJoin || "(?!)"})${gap})?(?<year>\\d{4})(?:${gap}(?:${yearTail || "(?!)"})(?![${LETTER}]))?)?`;

  /** prep? article? modifier? year? NAME modifier? year? postposition? */
  const namedPattern = (names: string): RegExp =>
    new RegExp(
      lead +
        optionalGroup("prep", [...(lex.before.in ?? []), ...(lex.before.since ?? [])], join) +
        (alternation(lex.before.articles)
          ? `(?:(?:${alternation(lex.before.articles)})${join})?`
          : "") +
        optionalGroup(
          "mb",
          [
            ...(lex.before.last ?? []),
            ...(lex.before.this ?? []),
            ...(lex.before.lastYear ?? []),
            ...(lex.before.thisYear ?? []),
          ],
          unspaced ? "\\s*" : join,
        ) +
        yearFirst +
        `(?<name>${names})` +
        (alternation([...(lex.after.last ?? []), ...(lex.after.this ?? [])])
          ? `(?:${gap}(?<ma>${alternation([...(lex.after.last ?? []), ...(lex.after.this ?? [])])}))?`
          : "") +
        yearAfter +
        (alternation([...(lex.after.in ?? []), ...(lex.after.since ?? [])])
          ? `(?:\\s*(?<post>${alternation([...(lex.after.in ?? []), ...(lex.after.since ?? [])])}))?`
          : "") +
        tail,
      "gu",
    );

  const marked = (m: RegExpExecArray): boolean =>
    Boolean(
      m.groups?.prep ||
      m.groups?.mb ||
      m.groups?.ma ||
      m.groups?.post ||
      m.groups?.year ||
      m.groups?.yb,
    );

  const patterns: TemporalPattern[] = [];

  // "letzte Woche", "la semaine dernière", "先週", "지난주".
  const relativeKind = lookup<RelativeWindow>(lex.relative);
  const relativeAlt = alternation([...relativeKind.keys()]);
  if (relativeAlt) {
    patterns.push({
      re: new RegExp(`${lead}(?:${relativeAlt})${tail}`, "gu"),
      resolve(m, now) {
        const kind = relativeKind.get(phraseKey(m[0]));
        if (!kind) return null;
        // Like English "today"/"yesterday": ordinary words too ("Heute" is a
        // news programme), so they come back as soft terms as well.
        const soft = kind === "today" || kind === "yesterday" ? phraseKey(m[0]) : undefined;
        return { range: relativeRange(kind, now), ...(soft ? { soft } : {}) };
      },
    });
  }

  // "im März", "en mars dernier", "в марте", "3月", "去年三月".
  const months = monthNames(lex);
  const numericMonth = lex.monthSuffix
    ? `(?<!${ANY_DIGIT})${ANY_DIGIT}{1,2}\\s*${suffix(lex.monthSuffix)}`
    : "";
  const monthAlt = [alternation([...months.keys()]), numericMonth].filter(Boolean).join("|");
  if (monthAlt) {
    patterns.push({
      re: namedPattern(monthAlt),
      resolve(m, now) {
        const name = m.groups?.name ?? "";
        const { year, refused } = yearOf(m);
        if (refused) return null;
        if (!lex.bareMonths && !marked(m)) return null; // "Mai Thai Rezept"
        // "3月", "３月", "3 월": the digits, ASCII or full-width, are the month.
        const digits = /[0-9\uFF10-\uFF19]/u.test(name)
          ? digitsOf(name.replace(/[^0-9\uFF10-\uFF19]/gu, ""))
          : null;
        const month = digits !== null ? digits - 1 : months.get(phraseKey(name));
        if (month === undefined || month < 0 || month > 11) return null;
        return {
          range: namedRange(month, 1, modifierOf(m), year, isSince(m), now),
          soft: phraseKey(name),
        };
      },
    });
  }

  // "im Herbst", "l'été dernier", "весной", "去年の春", "봄에".
  const seasonOf = new Map<string, Season>();
  for (const [season, forms] of Object.entries(lex.seasons) as [Season, readonly string[]][]) {
    for (const form of forms) seasonOf.set(phraseKey(form), season);
  }
  const dated = new Set(
    Object.values(lex.datedSeasons ?? {}).flatMap((forms) => (forms ?? []).map(phraseKey)),
  );
  // A one-character season (春) inside a longer word (青春, "youth") is not a
  // season, and an unspaced script has no boundary to say so — so a lone
  // character must not follow another ideograph.
  const seasonAlt = [...seasonOf.keys()]
    .sort((a, b) => b.length - a.length)
    .map((k) =>
      unspaced && [...k].length === 1
        ? `(?<!\\p{Script=Han})${escapeRegExp(k)}`
        : escapeRegExp(k).replace(/ /g, "\\s+"),
    )
    .join("|");
  if (seasonAlt) {
    patterns.push({
      re: namedPattern(seasonAlt),
      resolve(m, now, south) {
        const name = phraseKey(m.groups?.name ?? "");
        const season = seasonOf.get(name);
        if (!season) return null;
        const { year, refused } = yearOf(m);
        if (refused) return null;
        if (!dated.has(name) && !marked(m)) return null; // "Frühling Rezepte"
        return {
          range: namedRange(seasonStart(season, south), 3, modifierOf(m), year, isSince(m), now),
          soft: name,
        };
      },
    });
  }

  // "seit 2024", "en 2024", "2024年".
  const preps = alternation([...(lex.before.in ?? []), ...(lex.before.since ?? [])]);
  const yearOnly = lex.yearSuffix
    ? `(?<!${ANY_DIGIT})(?<year>\\d{4})\\s*${suffix(lex.yearSuffix)}` +
      (alternation(lex.after.since) ? `(?:\\s*(?<post>${alternation(lex.after.since)}))?` : "")
    : preps
      ? `${lead}(?<prep>${preps})${join}(?<year>\\d{4})(?:${gap}(?:${yearTail || "(?!)"}))?${tail}`
      : "";
  if (yearOnly) {
    patterns.push({
      re: new RegExp(yearOnly, "gu"),
      resolve(m, now) {
        const year = plausibleYear(m.groups?.year);
        if (year === null) return null;
        const base = yearRange(year);
        return { range: isSince(m) ? untilNow(base, now) : base, soft: m.groups?.year ?? "" };
      },
    });
  }

  const filler = new Set(lex.filler.map(phraseKey));
  return { filler, patterns, southern };
}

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
function recencyBoost(dateAdded: number, now: number): number {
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

export function scoreBookmark(
  bm: ManagerBookmark,
  tokens: readonly string[],
  now: number,
  extraTerms: readonly string[] = [],
  range: DateRange | null = null,
  relatedTerms: readonly string[] = [],
): number {
  const title = bm.title.toLowerCase();
  const host = bm.host; // already normalized
  const folder = bm.folderPath.toLowerCase();
  const url = bm.url.toLowerCase();
  const note = bm.note?.toLowerCase() ?? "";
  const context = bm.folderContext?.toLowerCase().normalize("NFC") ?? "";
  // A shared description can supply a missing term, but should not inflate
  // the score of every bookmark that already matches the word directly.
  const contextHit = (term: string) =>
    context ? WEIGHT.context * scoreField(context, term.normalize("NFC"), 1) : 0;

  const anyField = (term: string, weight: number): number =>
    scoreField(title, term, weight) +
    scoreField(host, term, weight) +
    scoreField(note, term, weight) +
    scoreField(folder, term, weight) +
    scoreField(url, term, weight);

  let score = 0;
  let viaAlternate = false;
  let missed = false;
  for (const token of tokens) {
    const hit = anyField(token, 1);
    if (hit > 0) {
      score +=
        scoreField(title, token, WEIGHT.title) +
        scoreField(host, token, WEIGHT.host) +
        scoreField(note, token, WEIGHT.note) +
        scoreField(folder, token, WEIGHT.folder) +
        scoreField(url, token, WEIGHT.url);
      continue;
    }

    const inherited = contextHit(token);
    if (inherited) {
      score += inherited;
      continue;
    }

    // The literal word is nowhere. Before excluding the bookmark, try the other
    // names for the same thing.
    //
    // This is the difference between a search that re-ranks and one that finds.
    // The gate used to `return 0` here, BEFORE `extraTerms` was ever read a few
    // lines below — so a synonym, whether from the lexicon or from the model,
    // could only add score to a row the literal query had already matched. It
    // could never add a row. Against the failure the evidence actually names —
    // people forget the word they filed something under — re-ranking a list
    // that does not contain the answer is worth nothing.
    //
    // On this library that is concrete: "javascript" cannot reach the folder
    // called "ES6", and "angularjs" cannot reach either "Angular" or
    // "Angular2", because `scoreField` is substring-only and those words share
    // no substring. `TOPIC_LEXICON` has known they are the same thing all
    // along; this file simply never asked it.
    let best = 0;
    for (const alt of alternatesFor(token)) {
      // Alternates score strictly below a literal hit, so a page that really
      // says "javascript" always outranks one that only says "es6".
      best = Math.max(best, anyField(alt, ALTERNATE_WEIGHT) || contextHit(alt));
    }
    if (best === 0) {
      // No name for this token lands anywhere. Smart search may still vouch
      // for the row below; without it, this is where the row is excluded.
      missed = true;
      continue;
    }
    score += best;
    viaAlternate = true;
  }

  if (missed) {
    // Smart search used to stop here: the gate excluded the row before the
    // model's terms were read, so turning it on only re-ordered what plain
    // search had already found — while the empty state offered it as the way
    // to "match related terms" to someone with zero results. Now one related
    // term naming the row lets it in, once per row rather than once per
    // missing token, so a row that misses more of the query earns no more for
    // it. At the start of a word in a field the user can see ("cost" finds
    // "costs"), never inside one and never in the URL: a two-letter model term
    // must not reach inside "build".
    let related = 0;
    for (const term of relatedTerms) {
      let hit = 0;
      for (const field of [title, host, note, folder]) {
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

interface SearchOptions {
  extraTerms?: readonly string[];
  /** "now" for the recency boost and for resolving "last week" — injectable so
   *  tests stay deterministic. Defaults to Date.now() here, never inside the
   *  pure helpers. */
  now?: number;
  /** Cap the result list (0/undefined = no cap). */
  limit?: number;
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

  // The model's terms alone may stand in for a missed token — see
  // `scoreBookmark`. Bounded by the same cap as every other soft term.
  const related = [
    ...new Set((opts.extraTerms ?? []).map((term) => term.trim().toLowerCase()).filter(Boolean)),
  ].slice(0, QUERY_LIMITS.MAX_SOFT_TERMS);

  const scored: ScoredBookmark[] = [];
  for (const bm of items) {
    const score = scoreBookmark(bm, tokens, now, extra, temporal.range, related);
    if (score > 0) scored.push({ bm, score });
  }
  scored.sort((a, b) => b.score - a.score || b.bm.dateAdded - a.bm.dateAdded);
  return opts.limit ? scored.slice(0, opts.limit) : scored;
}
