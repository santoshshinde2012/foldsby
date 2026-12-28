import {
  getManagerData,
  isReviewedBookmark,
  removeBookmark,
  renameBookmark,
} from "../lib/bookmarks/manager";
import { withBookmarkOperation } from "../lib/bookmarks/operation-lock";
import { peekTidyUndo } from "../lib/bookmarks/pending-undo";
import { canonicalBookmarkUrl } from "../lib/bookmarks/dupes";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { rememberDeletedDuplicate, snapshotBookmarkForUndo } from "./duplicate-undo";

// Editing the title or deleting the moved bookmark would invalidate its Undo.
// If this was a duplicate review also ensure that another reviewed copy is
// still present. Never delete a newly unique link on an old approval.
export function editBookmark(
  bookmark: ManagerBookmark,
  edit: { title: string } | { remove: true; copies: readonly ManagerBookmark[] },
): Promise<void> {
  return withBookmarkOperation(async () => {
    const pending = await peekTidyUndo();
    if (pending?.entries.some((entry) => entry.bookmarkId === bookmark.id)) {
      throw new Error("Bookmark move pending");
    }
    const data = await getManagerData();
    const folder = data.folders.find((f) => f.id === bookmark.parentId);
    if (!folder || folder.unmodifiable || folder.path !== bookmark.folderPath) {
      throw new Error("Bookmark folder changed");
    }
    if ("remove" in edit) {
      const remaining = new Map(data.bookmarks.map((item) => [item.id, item]));
      if (
        edit.copies.length &&
        !edit.copies.some(
          (other) =>
            other.id !== bookmark.id &&
            remaining.get(other.id)?.url === other.url &&
            canonicalBookmarkUrl(other.url) === canonicalBookmarkUrl(bookmark.url),
        )
      )
        throw new Error("No other reviewed copy remains");
      const undo = edit.copies.length ? await snapshotBookmarkForUndo(bookmark.id) : null;
      if (edit.copies.length && !undo) throw new Error("Could not snapshot bookmark for undo");
      if (!(await removeBookmark(bookmark.id, bookmark)))
        throw new Error("Bookmark removal refused");
      if (undo) await rememberDeletedDuplicate(undo);
      return;
    }
    const title = edit.title.trim();
    if (
      !title ||
      !(await isReviewedBookmark(bookmark.id, bookmark)) ||
      !(await renameBookmark(bookmark.id, title))
    ) {
      throw new Error("Bookmark rename refused");
    }
  });
}
