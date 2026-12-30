import { canonicalBookmarkUrl } from "../lib/bookmarks/dupes";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { tokenize } from "../shared/bookmarks";

// Generic labels often appear in both the title and the URL. Use the same
// tokenizer here so stop words and plural folding agree across fields.
const GENERIC = new Set(
  tokenize(
    "http https home docs documentation guide blog article tutorial help news how with from this that",
  ),
);
const FIELD_CHARS = 512;

function terms(bookmark: ManagerBookmark): Set<string> {
  let url: URL;
  try {
    url = new URL(bookmark.url);
  } catch {
    return new Set();
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return new Set();

  // Query parameters and fragments can contain incidental or private words.
  // A malformed escape should cost only the path, never a title or note.
  let path = "";
  try {
    path = decodeURIComponent(url.pathname.slice(0, FIELD_CHARS))
      .replace(/^\/[a-z]{2}(?:-[a-z]{2})?\//i, "/")
      .replace(/\.[a-z]{1,5}$/i, "");
  } catch {
    // Keep the other fields.
  }
  const title = bookmark.title.slice(0, FIELD_CHARS);
  const note = bookmark.note?.slice(0, FIELD_CHARS) ?? "";
  const tags = bookmark.tags?.join(" ").slice(0, FIELD_CHARS) ?? "";
  const topics = bookmark.directTopicNames?.join(" ").slice(0, FIELD_CHARS) ?? "";
  const pageMeta = bookmark.pageMeta?.slice(0, FIELD_CHARS) ?? "";
  return new Set(
    tokenize(`${title} ${note} ${tags} ${topics} ${pageMeta} ${path}`).filter(
      (word) => !GENERIC.has(word) && /\p{L}/u.test(word),
    ),
  );
}

interface Match {
  bookmark: ManagerBookmark;
  shared: string[];
  score: number;
}

function newestFirst(a: ManagerBookmark, b: ManagerBookmark): number {
  return b.dateAdded - a.dateAdded || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

// Tracked copies often have the same path and a less useful saved title.
// Prefer the copy that actually shows the reader what matched.
function preferCopy(next: Match, previous: Match, topics: Set<string>): boolean {
  if (next.shared.length !== previous.shared.length)
    return next.shared.length > previous.shared.length;
  const titleHits = ({ bookmark }: Match) =>
    new Set(tokenize(bookmark.title.slice(0, FIELD_CHARS)).filter((term) => topics.has(term))).size;
  const difference = titleHits(next) - titleHits(previous);
  return difference ? difference > 0 : newestFirst(next.bookmark, previous.bookmark) < 0;
}

/** Compare only with the selected bookmark. Keep frequencies for shared terms
 * so one distinctive word can outweigh a common word on the same site. */
export function relatedBookmarks(
  seed: ManagerBookmark,
  candidates: readonly ManagerBookmark[],
  limit = 8,
): ManagerBookmark[] {
  if (!(limit >= 1)) return [];
  const topics = terms(seed);
  if (topics.size === 0) return [];
  const seedKey = canonicalBookmarkUrl(seed.url);
  const byPage = new Map<string, Match>();
  for (const bookmark of candidates) {
    if (bookmark.id === seed.id) continue;
    const shared = [...terms(bookmark)].filter((term) => topics.has(term));
    if (shared.length === 0) continue;
    const key = canonicalBookmarkUrl(bookmark.url);
    if (key === seedKey) continue;
    // Count each page once, represented by the copy with the most evidence.
    const previous = byPage.get(key);
    const match = { bookmark, shared, score: 0 };
    if (!previous || preferCopy(match, previous, topics)) byPage.set(key, match);
  }
  const hits = [...byPage.values()];
  const frequency = new Map<string, number>();
  for (const hit of hits) {
    for (const term of hit.shared) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  }
  for (const hit of hits) {
    for (const term of hit.shared) hit.score += Math.log1p(hits.length / frequency.get(term)!);
    if (seed.host && hit.bookmark.host === seed.host) hit.score += 0.25;
  }
  const titleHits = (bookmark: ManagerBookmark) =>
    tokenize(bookmark.title).filter((term) => topics.has(term)).length;
  hits.sort(
    (a, b) =>
      b.score - a.score ||
      titleHits(b.bookmark) - titleHits(a.bookmark) ||
      newestFirst(a.bookmark, b.bookmark),
  );
  return hits.slice(0, limit).map((hit) => hit.bookmark);
}
