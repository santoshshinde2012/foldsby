import { learnFiling, noteFilingMiss } from "../../lib/bookmarks/db";
import { getManagerData, type ManagerFolder } from "../../lib/bookmarks/manager";
import { withBookmarkOperation } from "../../lib/bookmarks/operation-lock";
import {
  isMovedLearningSuppressedForRecovery,
  peekTidyUndo,
} from "../../lib/bookmarks/pending-undo";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { deriveBookmarkContext, filingKeysFor, FilingRuleSchema } from "../../shared/bookmarks";
import { eligibleDestination, eligibleSaveUrl, suggestionTitle } from "./eligibility";

/** A recent native correction supplies the previous bookmark and the new
 * folder. Explicit Keep supplies the current pair. No click or move is
 * inferred from a suggestion being shown. Stale/ineligible choices return
 * false; storage and native API failures reach the caller. */
export async function learnChoice(
  bookmark: ManagerBookmark,
  folder: ManagerFolder,
  // onMoved may wait for an earlier event past the suppression deadline.
  observedAt = Date.now(),
): Promise<boolean> {
  if (
    !eligibleSaveUrl(bookmark.url) ||
    !eligibleDestination(folder) ||
    (await isMovedLearningSuppressedForRecovery(bookmark.id, observedAt))
  ) {
    return false;
  }

  return withBookmarkOperation(async () => {
    // Apply journals before the native move. Undo removes that journal but
    // leaves its short-lived suppression for the asynchronous onMoved echo.
    const pending = await peekTidyUndo();
    if (pending?.entries.some((entry) => entry.bookmarkId === bookmark.id)) return false;
    if (await isMovedLearningSuppressedForRecovery(bookmark.id, observedAt)) return false;

    const { folders } = await getManagerData();
    const source = folders.find((item) => item.id === bookmark.parentId);
    const target = folders.find((item) => item.id === folder.id);
    if (
      !source ||
      source.unmodifiable ||
      source.path !== bookmark.folderPath ||
      !target ||
      !eligibleDestination(target) ||
      target.name !== folder.name ||
      target.path !== folder.path ||
      target.parentId !== folder.parentId ||
      target.syncing !== folder.syncing ||
      source.syncing !== target.syncing
    ) {
      return false;
    }

    const [live] = await chrome.bookmarks.get(bookmark.id);
    if (
      !live ||
      live.id !== bookmark.id ||
      live.unmodifiable ||
      live.url !== bookmark.url ||
      live.title !== bookmark.title ||
      (live.dateAdded ?? 0) !== bookmark.dateAdded ||
      live.parentId !== target.id ||
      live.syncing !== target.syncing
    ) {
      return false;
    }

    // Only durable rule keys go into storage.
    const title = suggestionTitle(live.title);
    const keys = filingKeysFor(deriveBookmarkContext(title, live.url)).filter(
      ({ key }) => FilingRuleSchema.shape.key.safeParse(key).success,
    );
    if (!keys.length) return false;
    await learnFiling(keys, target.name, Date.now(), true);
    return true;
  });
}

export async function missChoice(bookmark: ManagerBookmark, folderName: string): Promise<void> {
  if (!eligibleSaveUrl(bookmark.url) || !folderName.trim()) return;
  const title = suggestionTitle(bookmark.title);
  const keys = filingKeysFor(deriveBookmarkContext(title, bookmark.url)).filter(
    ({ key }) => FilingRuleSchema.shape.key.safeParse(key).success,
  );
  if (keys.length) await noteFilingMiss(keys, folderName);
}
