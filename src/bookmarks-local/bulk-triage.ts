import { withBookmarkOperation } from "../lib/bookmarks/operation-lock";
import { peekTidyUndo } from "../lib/bookmarks/pending-undo";
import { getManagerData, type ManagerFolder } from "../lib/bookmarks/manager";
import { setBookmarkTags, tagsForBookmark } from "../lib/bookmarks/tags";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { canFileIn } from "./moves";
import { deleteReviewed, type DuplicatePlan } from "./deletion";

/** The library projects parents before children. Count net departures
 * bottom-up so a move within a branch never empties its common ancestors. */
export function emptiedByMove(
  selected: readonly ManagerBookmark[],
  destinationId: string,
  folders: readonly ManagerFolder[],
): ManagerFolder[] {
  const leaving = new Map([[destinationId, -selected.length]]);
  for (const { parentId } of selected) leaving.set(parentId, (leaving.get(parentId) ?? 0) + 1);
  const emptied: ManagerFolder[] = [];
  for (let i = folders.length - 1; i >= 0; i--) {
    const folder = folders[i]!;
    const count = leaving.get(folder.id);
    if (!count) continue;
    if (count > 0 && count === folder.totalCount && folder.depth > 0 && !folder.folderType)
      emptied.push(folder);
    leaving.set(folder.parentId, (leaving.get(folder.parentId) ?? 0) + count);
  }
  return emptied;
}

export async function bulkMoveBookmarks(
  bookmarks: readonly ManagerBookmark[],
  destination: ManagerFolder,
  approvedEmpty: readonly ManagerFolder[] = [],
): Promise<void> {
  return withBookmarkOperation(async () => {
    if (await peekTidyUndo()) throw new Error("pending");
    const data = await getManagerData();
    const folders = new Map(data.folders.map((f) => [f.id, f]));
    const target = folders.get(destination.id);
    if (
      !target ||
      target.path !== destination.path ||
      target.parentId !== destination.parentId ||
      target.syncing !== destination.syncing ||
      target.folderType !== destination.folderType
    )
      throw new Error("stale");

    // Validate the whole batch before the first native write. A stale page or
    // a newly empty folder needs another review, even if the count is unchanged.
    const live = new Map(data.bookmarks.map((b) => [b.id, b]));
    for (const bookmark of bookmarks) {
      const current = live.get(bookmark.id);
      const source = folders.get(bookmark.parentId);
      if (
        !source ||
        !canFileIn(source, target) ||
        !current ||
        current.title !== bookmark.title ||
        current.url !== bookmark.url ||
        current.dateAdded !== bookmark.dateAdded ||
        current.parentId !== bookmark.parentId ||
        current.folderPath !== bookmark.folderPath
      )
        throw new Error("stale");
      live.delete(bookmark.id);
    }
    const emptied = emptiedByMove(bookmarks, target.id, data.folders);
    const approved = new Map(approvedEmpty.map((f) => [f.id, f.path]));
    if (emptied.length !== approved.size || emptied.some((f) => approved.get(f.id) !== f.path))
      throw new Error("Bulk move would affect different folders");
    for (const bookmark of bookmarks)
      await chrome.bookmarks.move(bookmark.id, { parentId: target.id });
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

export function bulkDeleteBookmarks(bookmarks: readonly ManagerBookmark[]): Promise<void> {
  return deleteReviewed(bookmarks);
}

export function deleteDuplicates({ keep, remove }: DuplicatePlan): Promise<void> {
  return deleteReviewed(remove, keep);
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
