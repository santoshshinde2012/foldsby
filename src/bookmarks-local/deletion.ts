import { canonicalBookmarkUrl } from "../lib/bookmarks/dupes";
import { getManagerData, isReviewedBookmark, removeBookmark } from "../lib/bookmarks/manager";
import { withBookmarkOperation } from "../lib/bookmarks/operation-lock";
import { peekTidyUndo } from "../lib/bookmarks/pending-undo";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { BULK_UNDO_KEY, DUPLICATE_UNDO_KEY, journalDeletion, snapshotter } from "./duplicate-undo";

export interface DuplicatePlan {
  keep: readonly ManagerBookmark[];
  remove: readonly ManagerBookmark[];
}

function reviewed(
  node: { title: string; url?: string; parentId?: string } | undefined,
  item: ManagerBookmark,
) {
  return node?.url === item.url && node.title === item.title && node.parentId === item.parentId;
}

// A generic bulk delete can intentionally remove every copy. A duplicate
// strategy must retain one particular reviewed copy in each URL group.
export function deleteReviewed(
  selected: readonly ManagerBookmark[],
  keep?: readonly ManagerBookmark[],
  single = false,
) {
  return withBookmarkOperation(async () => {
    if (!selected.length) return;
    const pending = await peekTidyUndo();
    if (
      pending &&
      (!single || pending.entries.some((entry) => entry.bookmarkId === selected[0]!.id))
    )
      throw new Error("pending");
    const { folders, bookmarks } = await getManagerData();
    const live = new Map(bookmarks.map((item) => [item.id, item]));
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const removals = new Set(selected.map((item) => item.id));
    if (removals.size !== selected.length) throw new Error("Duplicate removal ID");
    const keepers = new Map<string, ManagerBookmark>();
    for (const item of keep ?? []) {
      if (!removals.has(item.id) && reviewed(live.get(item.id), item))
        keepers.set(canonicalBookmarkUrl(item.url), item);
    }
    const snapshot = await snapshotter(bookmarks);
    const records = [];
    for (const item of selected) {
      const folder = byId.get(item.parentId);
      if (
        !folder ||
        folder.unmodifiable ||
        folder.path !== item.folderPath ||
        !reviewed(live.get(item.id), item)
      )
        throw new Error("Bookmark changed");
      if (keep && !keepers.has(canonicalBookmarkUrl(item.url)))
        throw new Error("No other reviewed copy remains");
      const [node] = await chrome.bookmarks.get(item.id);
      if (!node || !reviewed(node, item)) throw new Error("Bookmark changed");
      records.push(snapshot(node));
    }
    await journalDeletion(single ? DUPLICATE_UNDO_KEY : BULK_UNDO_KEY, records, async (index) => {
      const item = selected[index]!;
      if (!(await isReviewedBookmark(item.id, item))) throw new Error("Bookmark changed");
      if (keep) {
        const retained = keepers.get(canonicalBookmarkUrl(item.url))!;
        const [current] = await chrome.bookmarks.get(retained.id);
        if (!reviewed(current, retained)) throw new Error("No other reviewed copy remains");
      }
      if (!(await removeBookmark(item.id))) throw new Error("Bookmark removal refused");
    });
  });
}
