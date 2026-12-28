import { withBookmarkOperation } from "../lib/bookmarks/operation-lock";
import { peekTidyUndo } from "../lib/bookmarks/pending-undo";
import { getManagerData, removeBookmark } from "../lib/bookmarks/manager";
import { setBookmarkTags, tagsForBookmark } from "../lib/bookmarks/tags";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { canFileIn } from "./moves";
import { rememberBulkUndo, snapshotBookmarkForUndo, type DeletedDuplicate } from "./duplicate-undo";

export async function bulkMoveBookmarks(
  bookmarks: readonly ManagerBookmark[],
  destinationId: string,
): Promise<void> {
  return withBookmarkOperation(async () => {
    if (await peekTidyUndo()) throw new Error("pending");
    const data = await getManagerData();
    const destination = data.folders.find((folder) => folder.id === destinationId);
    if (!destination) throw new Error("stale");
    for (const bookmark of bookmarks) {
      const source = data.folders.find((folder) => folder.id === bookmark.parentId);
      if (!source || !canFileIn(source, destination)) throw new Error("stale");
      await chrome.bookmarks.move(bookmark.id, { parentId: destinationId });
    }
  });
}

export async function bulkAddTag(
  bookmarks: readonly ManagerBookmark[],
  tag: string,
): Promise<void> {
  const next = tag.trim();
  if (!next) throw new Error("invalid");
  for (const bookmark of bookmarks) {
    const current = await tagsForBookmark(bookmark.id, bookmark.url);
    if (current.includes(next)) continue;
    await setBookmarkTags(bookmark.id, bookmark.url, [...current, next]);
  }
}

export async function bulkDeleteBookmarks(bookmarks: readonly ManagerBookmark[]): Promise<void> {
  return withBookmarkOperation(async () => {
    if (await peekTidyUndo()) throw new Error("pending");
    const snapshots: DeletedDuplicate[] = [];
    for (const bookmark of bookmarks) {
      const snapshot = await snapshotBookmarkForUndo(bookmark.id);
      if (!snapshot) throw new Error("Could not snapshot bookmark for undo");
      snapshots.push(snapshot);
    }
    for (const bookmark of bookmarks) {
      if (!(await removeBookmark(bookmark.id, bookmark))) {
        throw new Error("Bookmark removal refused");
      }
    }
    await rememberBulkUndo(snapshots);
  });
}

export function duplicateKeepIds(
  groups: readonly { members: readonly ManagerBookmark[] }[],
  mode: "oldest" | "organized",
  folders: readonly { id: string; path: string; untitled?: true }[],
): { keep: ManagerBookmark[]; remove: ManagerBookmark[] } {
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const keep: ManagerBookmark[] = [];
  const remove: ManagerBookmark[] = [];
  for (const group of groups) {
    if (group.members.length < 2) continue;
    const chosen =
      mode === "oldest"
        ? group.members[0]!
        : ([...group.members].sort((a, b) => {
            const aFolder = folderById.get(a.parentId);
            const bFolder = folderById.get(b.parentId);
            const aScore = aFolder && !aFolder.untitled ? aFolder.path.split(" / ").length : 0;
            const bScore = bFolder && !bFolder.untitled ? bFolder.path.split(" / ").length : 0;
            return bScore - aScore || a.dateAdded - b.dateAdded;
          })[0] ?? group.members[0]!);
    keep.push(chosen);
    for (const member of group.members) {
      if (member.id !== chosen.id) remove.push(member);
    }
  }
  return { keep, remove };
}
