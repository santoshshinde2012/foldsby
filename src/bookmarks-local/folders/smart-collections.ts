import { hasCollectionFolder, type ManagerBookmark } from "../../lib/bookmarks/search";
import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import { MAX_CONTEXT_CHARS } from "../../lib/bookmarks/folder-limits";
import type { ReviewRow } from "./cleanup";
import type { CleanupLibrary } from "./cleanup-signals";
import { collectionForTopic } from "./collection-topics";
import { singleSignals } from "./single-signals";
import { topicKeywords } from "./topic-keywords";

export interface SmartCollection {
  name: string;
  members: { id: string; topic: string; context: string }[];
}

// Only consume leftover keyword proposals. A collection neither supplies
// destination evidence to the cleanup planner nor creates a Chrome node.
export async function smartCollections(
  data: CleanupLibrary,
  rows: readonly ReviewRow[],
  learnedNames: readonly string[] = [],
  checkpoint?: () => Promise<void>,
): Promise<SmartCollection[]> {
  const drafts = topicKeywords(data, rows, learnedNames);
  if (drafts.size < 2) return [];
  const folders = new Map(data.folders.map((f) => [f.id, f]));
  const pages = new Map<string, { site: string; key: string; bm: ManagerBookmark }>();
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const [i, bm] of data.bookmarks.entries()) {
    if (checkpoint && i % 128 === 0) await checkpoint();
    if (!drafts.has(bm.parentId) || bm.unmodifiable) continue;
    const page = singleSignals(bm);
    if (!page) continue;
    const key = canonicalBookmarkUrl(bm.url);
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
    pages.set(bm.parentId, { site: page.domain.split(".").slice(-2).join("."), key, bm });
  }
  const grouped = new Map<string, { group: SmartCollection; sites: Set<string> }>();
  for (const [i, row] of rows.entries()) {
    if (checkpoint && i % 128 === 0) await checkpoint();
    if (row.kind !== "semantic" || !row.topic) continue;
    const id = row.source;
    const name = collectionForTopic(row.topic);
    const terms = drafts.get(id);
    const page = pages.get(id);
    if (!name || !terms || !page || duplicates.has(page.key)) continue;
    // Native parents already provide this exact search without a keyword.
    if (hasCollectionFolder(page.bm, name)) continue;
    const context = terms + ", " + name;
    if (context.length > MAX_CONTEXT_CHARS) continue;
    const key = JSON.stringify([name, folders.get(id)!.syncing]);
    const bucket = grouped.get(key) ?? {
      group: { name, members: [] as SmartCollection["members"] },
      sites: new Set<string>(),
    };
    bucket.group.members.push({ id, topic: row.topic, context });
    bucket.sites.add(page.site);
    grouped.set(key, bucket);
    pages.delete(id);
  }
  return [...grouped.values()].filter((b) => b.sites.size > 1).map((b) => b.group);
}
