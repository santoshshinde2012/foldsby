// Smart Bookmarks — the duplicate finder.
//
// Everyone's library has the same page saved three times: once from the tab,
// once from a newsletter with `?utm_source=` glued on, once from a link that
// ended in a slash. They are one page and they read as three, which is why
// "clean up my bookmarks" is the second thing people ask this feature for
// (roadmap #2 in docs/explanation/design/bookmarks.md).
//
// The whole file is pure and framework-free: it takes the flat list that
// `getAllBookmarks()` in lib/bookmarks/file.ts produces and returns a report.
// Nothing here touches chrome.*, so the removal UI can preview safely and the
// tests need no fake tree.
//
// Two guarantees shape the design:
//
//   1. A "duplicate" is an EXACT match on a canonical key, never a guess. The
//      operation this feeds is deletion, so a false positive costs the user a
//      bookmark they wanted. Pages that merely look related — `?page=2`, a
//      locale prefix, /v1 vs /v2 of the same doc — come back in a separate
//      `similar` list that carries no keep/remove split precisely so no UI can
//      pre-tick it.
//   2. It is one pass. A 10k-bookmark library is an ordinary one, and the audit
//      already flagged full re-scans as a live cost elsewhere, so grouping is a
//      single Map build — never a pairwise comparison.

/** The minimum a bookmark needs to be de-duplicated. `BookmarkLeaf` from
 *  lib/bookmarks/file.ts satisfies it, and the finder is generic so callers get
 *  their own richer rows back (title, parentId) rather than a stripped copy.
 *
 *  `dateAdded` stays optional even though `getAllBookmarks()` projects it,
 *  because chrome.bookmarks documents it as optional and genuinely omits it on
 *  some nodes. {@link ageOf} is what decides what an absent date means. */
export interface DupeCandidate {
  id: string;
  url: string;
  dateAdded?: number;
}

/** A set of bookmarks that resolve to the same canonical URL. */
interface DuplicateGroup<T extends DupeCandidate = DupeCandidate> {
  /** The shared canonical key — stable, and safe to use as a React key. */
  key: string;
  /** Every member, oldest first. `members[0]` is always `keep`. */
  members: T[];
  /** The one to keep: the oldest, because it carries the longer history (its
   *  folder placement, and any visit history Chrome hangs off it). */
  keep: T;
  /** The rest, oldest first — what a "remove duplicates" action would delete. */
  remove: T[];
}

/** Bookmarks that are probably related but are NOT the same page. Deliberately
 *  has no `keep`/`remove`: this list is for a human to look at, and a shape
 *  with no removal suggestion in it cannot grow an auto-select by accident. */
interface SimilarGroup<T extends DupeCandidate = DupeCandidate> {
  /** The shared family key (host + path, with in-path numbers, versions and a
   *  leading locale folded away — see `familyPath`). */
  key: string;
  /** One representative per distinct canonical URL, oldest first. Capped at
   *  MAX_SIMILAR_MEMBERS; the report's `similarTruncated` says when that bites. */
  members: T[];
}

interface DuplicateReport<T extends DupeCandidate = DupeCandidate> {
  /** Exact-match groups, largest first. Always 2+ members each. */
  groups: DuplicateGroup<T>[];
  /** Near-matches, for display only. Never auto-selected. */
  similar: SimilarGroup<T>[];
  /** How many bookmarks were actually examined (see the two flags below). */
  scanned: number;
  /** Total removable bookmarks across `groups` — the headline number. */
  duplicateCount: number;
  /** True when `groups` is a partial view: the scan stopped at MAX_SCAN, or
   *  the group list or a group hit its cap. A surface showing `groups` must say
   *  so — silently under-reporting duplicates is a lie the user has no way to
   *  catch. */
  groupsTruncated: boolean;
  /** The same, for `similar`: the scan cap, or MAX_SIMILAR_GROUPS /
   *  MAX_SIMILAR_MEMBERS.
   *
   *  A separate flag because the two lists are shown separately. One shared
   *  `truncated` made the duplicates card — which shows only `groups` — say
   *  "the scan stopped early" whenever a similar family passed twenty members,
   *  and 21 bookmarks of one repo's issues (`/o/r/issues/N`, the numbers folded
   *  into one family) are enough for that. */
  similarTruncated: boolean;
}

// ---------------------------------------------------------------------------
// Caps. These live here rather than in BOOKMARK_LIMITS (src/shared/bookmarks.ts)
// because that file is a shared contract for persisted+messaged shapes, and
// nothing here is persisted or messaged — these bound one in-memory pass. If a
// second module ever needs them, that is the moment to promote them.
// ---------------------------------------------------------------------------

/** Bookmarks examined. A 10k library is normal and a 50k one is a hoarder;
 *  past this we stop and say so rather than freezing the page. */
const MAX_SCAN = 50_000;

/** Exact groups returned. Beyond a few hundred the list is not something a
 *  human reviews, it is something they need a different tool for. */
const MAX_GROUPS = 5_000;

/** Members kept per group. A group of 200 is a sync accident; showing the
 *  oldest 100 is enough to act on. */
const MAX_GROUP_MEMBERS = 100;

const MAX_SIMILAR_GROUPS = 100;

/** Members shown per similar family. Nothing here is removable, so this is a
 *  "here is the shape of it" sample rather than a work list — but a sample is
 *  still a partial view, and hitting it sets `similarTruncated`. */
const MAX_SIMILAR_MEMBERS = 20;

/** Above this we skip canonicalization and key on the raw string. A bookmarked
 *  `data:` URL can be a megabyte, and parsing/re-encoding one per bookmark is
 *  work with no payoff — nobody has the same megabyte saved twice with
 *  different UTM tags. Raw equality still groups genuine copies. */
const MAX_URL_CHARS = 2048;

/** Query parameters that identify a click, not a page. Dropping them is what
 *  makes the newsletter copy and the tab copy of an article the same bookmark.
 *  Matched case-insensitively: `UTM_SOURCE` is as much a tracking tag as
 *  `utm_source`, whatever the RFC says about parameter-name case. */
const TRACKING_PARAMS = new Set(["fbclid", "gclid", "mc_eid", "ref", "ref_src"]);

const TRACKING_PREFIX = "utm_";

/** Only these get canonicalized. Everything else — `file:`, `chrome:`,
 *  `javascript:` — is compared verbatim: there is no host to lowercase and no
 *  query convention to trust, so normalizing would be guessing. */
const WEB_PROTOCOLS = new Set(["http:", "https:"]);

/** Scheme marker for the canonical key. http and https collapse into one on
 *  purpose: a bookmark saved before a site moved to TLS is the same page, and
 *  in 2026 the http copy is a redirect. Keeping them apart would leave the most
 *  common "why is this still listed twice" case unsolved.
 *
 *  Loopback hosts are excluded from that collapse — see {@link isLoopbackHost}. */
const WEB_SCHEME = "web://";

/** Hosts that resolve to the machine the browser runs on. */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** True for a host served off the developer's own machine, where `http://x:3000`
 *  and `https://x:3000` are two servers they started, not one site part-way
 *  through a TLS migration. This report drives a delete button, so these keep
 *  their scheme in the key and are never offered as copies of each other. They
 *  still share a family, so the pair is visible under `similar`. */
function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname) || hostname.endsWith(".localhost");
}

/** A path segment that is a language tag, e.g. `en`, `pt-br`. */
const LOCALE_SEGMENT = /^[a-z]{2}(-[a-z]{2})?$/i;

/** A path segment that is a version, e.g. `v1`, `v2.3`. */
const VERSION_SEGMENT = /^v\d+(\.\d+)*$/i;

/** A path segment that is a bare number: a page number, an id, or a year. */
const NUMBER_SEGMENT = /^\d+$/;

/** Placeholder for a segment that varies between pages of one thing. */
const VARIABLE_SEGMENT = "#";

interface Canonical {
  /** Exact-match key. Two bookmarks are duplicates iff these are equal. */
  key: string;
  /** Loose "same thing, different page/version/locale" key. "" = no family,
   *  which excludes the bookmark from the `similar` pass entirely. */
  family: string;
}

/** Strip a single trailing slash, matching `sameBookmarkPage` in
 *  background/index.ts — "/docs/" and "/docs" are one page on every server
 *  anyone has met. The root path collapses to "". */
function trimPath(pathname: string): string {
  return pathname.replace(/\/$/, "");
}

/** Three-way compare for sort chains, over strings or (possibly infinite)
 *  numbers. */
function compare(a: string | number, b: string | number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

function isTracking(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith(TRACKING_PREFIX) || TRACKING_PARAMS.has(lower);
}

/** Surviving params, sorted by name then value.
 *
 *  Sorted because `?b=2&a=1` and `?a=1&b=2` are the same request, and a user
 *  who saved one from a link and one from the address bar should not see two
 *  bookmarks. By value as well as name because `URLSearchParams.sort()` only
 *  orders by name, which would still split `?a=1&a=2` from `?a=2&a=1`. */
function canonicalQuery(params: URLSearchParams): string {
  const kept: [string, string][] = [];
  for (const [name, value] of params) {
    if (!isTracking(name)) kept.push([name, value]);
  }
  if (kept.length === 0) return "";
  kept.sort((a, b) => compare(a[0], b[0]) || compare(a[1], b[1]));
  const out = new URLSearchParams();
  for (const [name, value] of kept) out.append(name, value);
  return `?${out.toString()}`;
}

/** The family key: host + path with the parts that vary between pages of one
 *  resource folded away. Only ever feeds `similar`, never a removal. */
function familyPath(pathname: string): string {
  const segments = trimPath(pathname).split("/");
  // segments[0] is "" for an absolute path; the first real segment is [1].
  const first = segments[1];
  // A leading locale prefix, and only when something follows it — `/en` alone
  // is a page, `/en/docs` is the English copy of `/docs`. Two-letter segments
  // are ambiguous ("it" is Italian and also a word), which is exactly why this
  // result is labelled "similar" and never pre-selected.
  if (first !== undefined && segments.length > 2 && LOCALE_SEGMENT.test(first))
    segments.splice(1, 1);
  // A number folds only when a real segment precedes it: `/docs/page/2` keeps
  // "/docs/page" to name the family, whereas folding `/2020` would leave the
  // family as bare "host/#" and file every root-level article id on the site
  // into one pile that MAX_SIMILAR_MEMBERS then cuts to an arbitrary 20.
  // A version folds anywhere, because `v1` names itself as one of a series.
  return segments
    .map((s, i) =>
      VERSION_SEGMENT.test(s) || (i > 1 && NUMBER_SEGMENT.test(s)) ? VARIABLE_SEGMENT : s,
    )
    .join("/");
}

function canonicalize(url: string): Canonical {
  // Trimmed first, and once: every path out of here that falls back to string
  // equality uses this value, so a padded copy of a URL groups with the bare one
  // whether it is too long to parse, unparseable, or not a web URL at all.
  const raw = url.trim();
  // Long URLs are compared verbatim — see MAX_URL_CHARS.
  if (raw.length > MAX_URL_CHARS) return { key: raw, family: "" };
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    // Not parseable (a stray note, a relative path someone hand-edited into the
    // tree). Exact equality is the only honest answer.
    return { key: raw, family: "" };
  }
  if (!WEB_PROTOCOLS.has(parsed.protocol)) return { key: raw, family: "" };

  // `URL` already lowercases and punycodes the hostname and drops the default
  // port; a leading "www." is ours to remove. The path keeps its case — plenty
  // of sites (GitHub, npm scopes, S3) serve different pages for different
  // capitalization, and folding it would merge two real bookmarks into one.
  const host = parsed.hostname.replace(/^www\./, "") + (parsed.port ? `:${parsed.port}` : "");
  const path = trimPath(parsed.pathname);
  const scheme = isLoopbackHost(parsed.hostname) ? `${parsed.protocol}//` : WEB_SCHEME;
  // A fragment may be an SPA route, a section the person wanted to retain,
  // or a text selection. Preserve all nonempty fragments for deletion safety.
  // Related anchors/routes still share a display-only `family` below.
  return {
    key: `${scheme}${host}${path}${canonicalQuery(parsed.searchParams)}${parsed.hash}`,
    family: `${host}${familyPath(parsed.pathname)}`,
  };
}

/**
 * The canonical form of a bookmark URL — equal strings mean the same page.
 *
 * Exported for the UI (to show why two bookmarks were grouped) and because it
 * is the single thing worth testing exhaustively.
 */
export function canonicalBookmarkUrl(url: string): string {
  return canonicalize(url).key;
}

/** `dateAdded` sorted oldest-first, with unknown last.
 *
 *  Chrome's own manager uses 0 for "unknown", so 0 and undefined are the same
 *  thing here. Unknown sorts LAST so that a bookmark with a real 2019 date wins
 *  the keep slot over one whose date we simply do not have — the point of
 *  keeping the oldest is the history, and a missing date is no evidence of any. */
function ageOf(bm: DupeCandidate): number {
  const d = bm.dateAdded;
  return d === undefined || d <= 0 ? Number.POSITIVE_INFINITY : d;
}

/** Sort in place, oldest first. Array#sort is stable, so equal (or equally
 *  unknown) dates keep their input order — which for `getAllBookmarks()` is
 *  tree order, i.e. what the user sees in the manager. */
function byAge<T extends DupeCandidate>(items: T[]): T[] {
  return items.sort((a, b) => compare(ageOf(a), ageOf(b)));
}

/**
 * Find duplicate bookmarks in one pass.
 *
 * Cost is O(n) in the library size — one Map insert per bookmark — plus a sort
 * within each group, which is bounded by the group's own size. Nothing compares
 * bookmarks pairwise.
 *
 * `getAllBookmarks()` carries `dateAdded`, so "keep the oldest" means what it
 * says. It did not when this module was written — every group tied and the keep
 * fell out of tree order, which was deterministic and safe and not the promise.
 * A member whose node genuinely has no date still sorts last; see {@link ageOf}.
 */
export function findDuplicateBookmarks<T extends DupeCandidate>(
  bookmarks: readonly T[],
): DuplicateReport<T> {
  const scanned = Math.min(bookmarks.length, MAX_SCAN);
  // Stopping the scan short leaves BOTH lists partial; the other caps bite one.
  const scanTruncated = bookmarks.length > MAX_SCAN;
  let groupsTruncated = scanTruncated;
  let similarTruncated = scanTruncated;

  const byKey = new Map<string, T[]>();
  // family -> canonical key -> first bookmark seen with that key. Nested so the
  // "2+ DISTINCT pages" test for a similar group is a size check, not a scan.
  const byFamily = new Map<string, Map<string, T>>();

  for (let i = 0; i < scanned; i++) {
    const bm = bookmarks[i];
    if (bm === undefined || !bm.url) continue;
    const { key, family } = canonicalize(bm.url);
    const bucket = byKey.get(key);
    if (bucket) bucket.push(bm);
    else byKey.set(key, [bm]);

    if (family) {
      let fam = byFamily.get(family);
      if (!fam) {
        fam = new Map<string, T>();
        byFamily.set(family, fam);
      }
      // First-seen wins; the representative is replaced with the group's `keep`
      // below, once the members are sorted.
      if (!fam.has(key)) fam.set(key, bm);
    }
  }

  const groups: DuplicateGroup<T>[] = [];
  const keepByKey = new Map<string, T>();
  for (const [key, members] of byKey) {
    if (members.length < 2) continue;
    const sorted = byAge(members);
    if (sorted.length > MAX_GROUP_MEMBERS) {
      sorted.length = MAX_GROUP_MEMBERS;
      groupsTruncated = true;
    }
    const keep = sorted[0]!;
    keepByKey.set(key, keep);
    groups.push({ key, members: sorted, keep, remove: sorted.slice(1) });
  }

  // Biggest mess first — that is where a user's cleanup pays off most. Ties go
  // to the older group, then to the key, so the order never wobbles between
  // runs on the same library.
  // Subtracting the ages would be shorter and wrong: an all-unknown group gives
  // Infinity - Infinity = NaN, and a comparator that returns NaN scrambles the
  // order it was meant to fix.
  groups.sort(
    (a, b) =>
      b.remove.length - a.remove.length ||
      compare(ageOf(a.keep), ageOf(b.keep)) ||
      compare(a.key, b.key),
  );
  if (groups.length > MAX_GROUPS) {
    groups.length = MAX_GROUPS;
    groupsTruncated = true;
  }

  const similar: SimilarGroup<T>[] = [];
  for (const [family, distinct] of byFamily) {
    // One distinct canonical key means the family is either a single page or an
    // exact-duplicate group already reported above.
    if (distinct.size < 2) continue;
    // Show the group's `keep` rather than whichever copy we happened to meet
    // first, so the same bookmark represents the page in both lists.
    const reps = byAge([...distinct].map(([key, first]) => keepByKey.get(key) ?? first));
    similar.push({ key: family, members: reps });
  }
  // Sorted before either cap, not after: cutting the list first would drop
  // families in Map-insertion order and keep an arbitrary hundred instead of the
  // hundred worth looking at, and capping members first would flatten a
  // 200-page family and a 21-page one to the same length before the compare.
  similar.sort((a, b) => b.members.length - a.members.length || compare(a.key, b.key));
  if (similar.length > MAX_SIMILAR_GROUPS) {
    similar.length = MAX_SIMILAR_GROUPS;
    similarTruncated = true;
  }
  for (const group of similar) {
    if (group.members.length > MAX_SIMILAR_MEMBERS) {
      group.members.length = MAX_SIMILAR_MEMBERS;
      similarTruncated = true;
    }
  }

  const duplicateCount = groups.reduce((n, g) => n + g.remove.length, 0);
  return { groups, similar, scanned, duplicateCount, groupsTruncated, similarTruncated };
}
