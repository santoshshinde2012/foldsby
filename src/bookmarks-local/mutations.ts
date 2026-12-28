import {
  getManagerData,
  isReviewedBookmark,
  removeBookmark,
  renameBookmark,
} from "../lib/bookmarks/manager";
import { withBookmarkOperation } from "../lib/bookmarks/operation-lock";
import { peekTidyUndo } from "../lib/bookmarks/pending-undo";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { deleteReviewed } from "./deletion";

// Editing the title or deleting the moved bookmark would invalidate its Undo.
// If this was a duplicate review also ensure that another reviewed copy is
// still present. Never delete a newly unique link on an old approval.
export function editBookmark(
  bookmark: ManagerBookmark,
  edit: { title: string } | { remove: true; copies: readonly ManagerBookmark[] },
): Promise<void> {
  if ("remove" in edit && edit.copies.length) return deleteReviewed([bookmark], edit.copies, true);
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
      if (!(await removeBookmark(bookmark.id, bookmark)))
        throw new Error("Bookmark removal refused");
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
