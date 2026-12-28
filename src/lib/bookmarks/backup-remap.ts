import { canonicalBookmarkUrl } from "./dupes";
import type { ManagerBookmark } from "./search";
import type { ManagerFolder } from "./manager";
import type { BookmarkBackup } from "./backup";

export interface LiveLibraryIndex {
  bookmarksById: ReadonlyMap<string, ManagerBookmark>;
  bookmarksByUrl: ReadonlyMap<string, ManagerBookmark>;
  foldersById: ReadonlyMap<string, ManagerFolder>;
  foldersByPath: ReadonlyMap<string, ManagerFolder>;
}

export function indexLiveLibrary(
  bookmarks: readonly ManagerBookmark[],
  folders: readonly ManagerFolder[],
): LiveLibraryIndex {
  const bookmarksById = new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark]));
  const bookmarksByUrl = new Map<string, ManagerBookmark>();
  for (const bookmark of bookmarks) {
    const key = canonicalBookmarkUrl(bookmark.url);
    if (!bookmarksByUrl.has(key)) bookmarksByUrl.set(key, bookmark);
  }
  const foldersById = new Map(folders.map((folder) => [folder.id, folder]));
  const foldersByPath = new Map<string, ManagerFolder>();
  for (const folder of folders) {
    if (!foldersByPath.has(folder.path)) foldersByPath.set(folder.path, folder);
  }
  return { bookmarksById, bookmarksByUrl, foldersById, foldersByPath };
}

function liveBookmark(
  index: LiveLibraryIndex,
  bookmarkId: string,
  url: string,
): ManagerBookmark | undefined {
  const byId = index.bookmarksById.get(bookmarkId);
  if (byId && byId.url === url) return byId;
  return index.bookmarksByUrl.get(canonicalBookmarkUrl(url));
}

function liveFolder(
  index: LiveLibraryIndex,
  folderId: string,
  folderPath?: string,
): ManagerFolder | undefined {
  const byId = index.foldersById.get(folderId);
  if (byId) return byId;
  return folderPath ? index.foldersByPath.get(folderPath) : undefined;
}

/** Remap private records onto the current profile's native IDs. */
export class BookmarkRemapper {
  constructor(private readonly index: LiveLibraryIndex) {}

  remap(backup: BookmarkBackup): BookmarkBackup {
    const notes = [];
    const seenNotes = new Set<string>();
    for (const row of backup.notes) {
      const live = liveBookmark(this.index, row.bookmarkId, row.url);
      const bookmarkId = live?.id ?? row.bookmarkId;
      const url = live?.url ?? row.url;
      if (seenNotes.has(bookmarkId)) continue;
      seenNotes.add(bookmarkId);
      notes.push({ ...row, bookmarkId, url });
    }

    const tags = [];
    const seenTags = new Set<string>();
    for (const row of backup.tags) {
      const live = liveBookmark(this.index, row.bookmarkId, row.url);
      if (!live) continue;
      if (seenTags.has(live.id)) continue;
      seenTags.add(live.id);
      tags.push({ ...row, bookmarkId: live.id, url: live.url });
    }

    const metadata = [];
    const seenMeta = new Set<string>();
    for (const row of backup.metadata) {
      const live = liveBookmark(this.index, row.bookmarkId, row.url);
      if (!live) continue;
      if (seenMeta.has(live.id)) continue;
      seenMeta.add(live.id);
      metadata.push({ ...row, bookmarkId: live.id, url: live.url });
    }

    const contexts = [];
    const seenContexts = new Set<string>();
    for (const row of backup.contexts) {
      const live = liveFolder(this.index, row.folderId, row.folderPath);
      if (!live || seenContexts.has(live.id)) continue;
      seenContexts.add(live.id);
      contexts.push({ folderId: live.id, context: row.context, folderPath: live.path });
    }

    return { ...backup, notes, tags, metadata, contexts };
  }
}
