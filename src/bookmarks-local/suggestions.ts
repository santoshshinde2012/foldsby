import { canonicalBookmarkUrl } from "../lib/bookmarks/dupes";
import { isPrivateHost } from "../lib/bookmarks/link-health";
import { searchBookmarks, type ManagerBookmark } from "../lib/bookmarks/search";
import { deriveBookmarkContext, deriveTopicFolder } from "../shared/bookmarks";

export const SUGGESTION_SAMPLE_SIZE = 250;
const MAX_SUGGESTIONS = 5;

type Groups = Map<string, ManagerBookmark[]>;

function add(groups: Groups, label: string, page: ManagerBookmark): void {
  const pages = groups.get(label);
  if (pages) pages.push(page);
  else groups.set(label, [page]);
}

/** Newest first within the current folder. Deduplicate by canonical URL, then
 * use only the title and site for topic discovery and search verification. */
export function suggestedSearches(recent: readonly ManagerBookmark[]): string[] {
  const topics: Groups = new Map();
  const sites: Groups = new Map();
  const seen = new Set<string>();
  for (const bookmark of recent.slice(0, SUGGESTION_SAMPLE_SIZE)) {
    // Beyond this length the duplicate engine compares URLs verbatim.
    if (bookmark.url.length > 2048) continue;
    let url: URL;
    try {
      url = new URL(bookmark.url);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (url.username || url.password || isPrivateHost(url.hostname)) continue;
    const key = canonicalBookmarkUrl(bookmark.url);
    if (seen.has(key)) continue;
    seen.add(key);

    const title = bookmark.title.slice(0, 256).replace(/https?:\/\/\S+/gi, "");
    const context = deriveBookmarkContext(
      `${title} ${(bookmark.tags ?? []).join(" ")}`,
      bookmark.url,
    );
    const page: ManagerBookmark = {
      id: bookmark.id,
      title,
      host: context.host,
      url: `${url.origin}${url.pathname}`,
      ...(bookmark.tags?.length ? { tags: bookmark.tags } : {}),
      folderName: "",
      folderPath: "",
      parentId: "",
      dateAdded: bookmark.dateAdded,
    };
    const topic = deriveTopicFolder(context)?.name;
    if (topic && /\p{L}/u.test(topic)) add(topics, topic, page);
    if (page.host.length <= 64) add(sites, page.host, page);
  }

  const suggestions: string[] = [];
  const covered = new Set<ManagerBookmark>();
  for (const groups of [topics, sites]) {
    // Stable ties keep the newest group's place. Search only the supporting
    // pages: each page participates in at most one topic and one site lookup.
    for (const [label, pages] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
      if (pages.length < 2 || pages.every((page) => covered.has(page))) continue;
      // A classifier alias (e.g. BigQuery → Google Cloud) need not be a
      // two-way search synonym. Never offer a chip its own pages can't find.
      const hits = searchBookmarks(pages, label);
      if (hits.length < 2 || hits.every(({ bm }) => covered.has(bm))) continue;
      suggestions.push(label);
      for (const { bm } of hits) covered.add(bm);
      if (suggestions.length === MAX_SUGGESTIONS) return suggestions;
    }
  }
  return suggestions;
}
