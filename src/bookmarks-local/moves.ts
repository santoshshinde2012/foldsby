import { canSuggestFrom, withinSource } from "./suggestions/filing-source";
import { getManagerData, type ManagerData, type ManagerFolder } from "../lib/bookmarks/manager";
import { withBookmarkOperation } from "../lib/bookmarks/operation-lock";
import { clearTidyUndo, peekTidyUndo } from "../lib/bookmarks/pending-undo";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { applyTidy, undoTidyWithRecovery, type TidyUndo } from "../lib/bookmarks/tidy";

// This extension only creates one-link journals with a reviewed destination.
// The general Tidy store also accepts older entries without native identity.
async function pending(): Promise<TidyUndo | null> {
  const saved = await peekTidyUndo();
  if (saved && (saved.entries.length !== 1 || !saved.entries[0]?.destinationId)) {
    throw new Error("Invalid bookmark move recovery");
  }
  return saved;
}

// Even peeking can remove an expired journal. Serialize it with Apply and
// coalesce simultaneous refreshes so a second read cannot cancel the first.
let reading: Promise<TidyUndo | null> | undefined;
export function readPendingMove(): Promise<TidyUndo | null> {
  return (reading ??= withBookmarkOperation(pending).finally(() => {
    reading = undefined;
  }));
}

// A local and an account folder can have the same path. Never change sync
// status as a side effect of filing. Older Chrome omits it on both folders.
export function canFileIn(source: ManagerFolder, target: ManagerFolder): boolean {
  return (
    !source.unmodifiable &&
    !target.unmodifiable &&
    !target.untitled &&
    target.id !== source.id &&
    source.syncing === target.syncing
  );
}

// Only a completed move of a different, unchanged bookmark can be kept
// from a later card. Interrupted recovery still needs the full review.
export function canReplaceUndo(previous: TidyUndo, data: ManagerData, nextId: string): boolean {
  const entry = previous.entries[0];
  return (
    !!entry?.learning &&
    !entry.restored &&
    entry.bookmarkId !== nextId &&
    data.bookmarks.some(
      (item) =>
        item.id === entry.bookmarkId &&
        item.parentId === entry.destinationId &&
        item.title === entry.title &&
        item.url === entry.url,
    )
  );
}

export function fileReviewSuggestion(
  bookmark: ManagerBookmark,
  destination: ManagerFolder,
): Promise<TidyUndo> {
  return moveBookmark(bookmark, destination, "filing");
}

export function fileBookmark(
  bookmark: ManagerBookmark,
  destination: ManagerFolder,
  previous?: TidyUndo,
): Promise<TidyUndo> {
  return moveBookmark(bookmark, destination, "explicit", previous);
}

function moveBookmark(
  bookmark: ManagerBookmark,
  destination: ManagerFolder,
  origin: "filing" | "explicit",
  previous?: TidyUndo,
): Promise<TidyUndo> {
  return withBookmarkOperation(async () => {
    if (previous) await reviewedMove(previous);
    else if (await pending()) throw new Error("A bookmark move is awaiting review");

    // Tidy checks the native IDs and leaf fields at write time. Also reject
    // changed paths and managed *ancestors* inherited by the manager projection.
    const data = await getManagerData();
    if (previous && !canReplaceUndo(previous, data, bookmark.id))
      throw new Error("Previous move changed");
    const { folders } = data;
    const source = folders.find((folder) => folder.id === bookmark.parentId);
    const target = folders.find((folder) => folder.id === destination.id);
    if (
      !source ||
      source.path !== bookmark.folderPath ||
      !target ||
      !canFileIn(source, target) ||
      target.name !== destination.name ||
      target.path !== destination.path ||
      target.parentId !== destination.parentId ||
      target.syncing !== destination.syncing ||
      target.folderType !== destination.folderType
    ) {
      throw new Error("Reviewed bookmark folders changed");
    }

    // Another tab may have moved the remaining pages since Review filing.
    // Use the full live subtree, before creating an Undo journal or learning.
    if (
      origin === "filing" &&
      !canSuggestFrom(source) &&
      !withinSource(source.id, target, new Map(folders.map((folder) => [folder.id, folder])))
    ) {
      throw new Error("Filing suggestion would empty its source folder");
    }

    const applied = await applyTidy([
      {
        bookmarkId: bookmark.id,
        title: bookmark.title,
        url: bookmark.url,
        fromFolderId: source.id,
        fromFolderName: source.name,
        toFolderId: target.id,
        toFolderName: target.name,
        reason: "",
      },
    ]);
    if (!applied.entries.length) throw new Error("Bookmark move failed");
    // Capture this exact serialized journal while still holding the operation
    // lock. A card can never undo a subsequent move by another view.
    const journal = await pending();
    if (!journal) throw new Error("Bookmark recovery missing");
    return journal;
  });
}

// A different tab may have resolved this move and saved a new one since
// the banner rendered. Both snapshots come from the same strict schema.
async function reviewedMove(expected: TidyUndo): Promise<TidyUndo> {
  const current = await pending();
  if (!current || JSON.stringify(current) !== JSON.stringify(expected)) {
    throw new Error("Bookmark move recovery changed");
  }
  return current;
}

export function undoMove(expected: TidyUndo): Promise<void> {
  return withBookmarkOperation(async () => {
    const current = await reviewedMove(expected);
    const entry = current.entries[0]!;
    const { folders } = await getManagerData();
    const original = folders.find((folder) => folder.id === entry.parentId);
    const filed = folders.find((folder) => folder.id === entry.destinationId);
    if (
      !original ||
      original.unmodifiable ||
      filed?.unmodifiable ||
      (filed && original.syncing !== filed.syncing)
    ) {
      throw new Error("Bookmark folders unavailable for undo");
    }

    // A failed native move or learning write must keep the retry journal.
    const { remaining } = await undoTidyWithRecovery(current);
    if (remaining.entries.length) throw new Error("Bookmark undo incomplete");
    await clearTidyUndo();
  });
}

export function keepMove(expected: TidyUndo): Promise<void> {
  return withBookmarkOperation(async () => {
    await reviewedMove(expected);
    await clearTidyUndo();
  });
}
