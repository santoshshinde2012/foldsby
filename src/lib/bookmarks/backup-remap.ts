import { canonicalBookmarkUrl } from "./dupes";
import type { ManagerBookmark } from "./search";
import type { ManagerFolder } from "./manager";
import type { BookmarkBackup } from "./backup";

export class BackupMatchError extends Error {}

// An absent entry has no match. A null entry has more than one, so selecting
// whichever happened to appear first would attach private data arbitrarily.
type Candidates<T> = ReadonlyMap<string, T | null>;

export interface LiveLibraryIndex {
  bookmarksById: ReadonlyMap<string, ManagerBookmark>;
  bookmarksByUrl: Candidates<ManagerBookmark>;
  byCanonicalUrl: Candidates<ManagerBookmark>;
  foldersById: ReadonlyMap<string, ManagerFolder>;
  foldersByPath: Candidates<ManagerFolder>;
}

function candidates<T>(rows: readonly T[], keyFor: (row: T) => string): Candidates<T> {
  const index = new Map<string, T | null>();
  for (const row of rows) {
    const key = keyFor(row);
    index.set(key, index.has(key) ? null : row);
  }
  return index;
}

function uniqueMatch<T>(index: Candidates<T>, key: string): T | undefined {
  const match = index.get(key);
  if (match === null) throw new BackupMatchError("Ambiguous backup destination");
  return match;
}

function canonicalKey(url: string): string {
  // Never use the duplicate finder's protocol/userinfo folding to carry a
  // private record across a scheme or credentials change.
  if (url.length <= 2048) {
    try {
      const parsed = new URL(url);
      if (!parsed.username && !parsed.password && /^https?:$/.test(parsed.protocol)) {
        return parsed.protocol + canonicalBookmarkUrl(url);
      }
    } catch {
      // Native bookmarks can include non-URLs. Require an exact match for them.
    }
  }
  return "exact:" + url;
}

export function indexLiveLibrary(
  bookmarks: readonly ManagerBookmark[],
  folders: readonly ManagerFolder[],
): LiveLibraryIndex {
  return {
    bookmarksById: new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark])),
    bookmarksByUrl: candidates(bookmarks, (bookmark) => bookmark.url),
    byCanonicalUrl: candidates(bookmarks, (bookmark) => canonicalKey(bookmark.url)),
    foldersById: new Map(folders.map((folder) => [folder.id, folder])),
    foldersByPath: candidates(folders, (folder) => folder.path),
  };
}

function liveBookmark(
  index: LiveLibraryIndex,
  bookmarkId: string,
  url: string,
): ManagerBookmark | undefined {
  const byId = index.bookmarksById.get(bookmarkId);
  if (byId?.url === url) return byId;
  return (
    uniqueMatch(index.bookmarksByUrl, url) ?? uniqueMatch(index.byCanonicalUrl, canonicalKey(url))
  );
}

function liveFolder(index: LiveLibraryIndex, folderId: string, folderPath?: string): ManagerFolder {
  const byId = index.foldersById.get(folderId);
  if (byId && (!folderPath || byId.path === folderPath)) return byId;
  const target = folderPath && uniqueMatch(index.foldersByPath, folderPath);
  // Folder keywords are joined by ID alone. A missing destination cannot be
  // kept inactive the way a note, tag or page description can.
  if (!target) throw new BackupMatchError("Backup folder not found");
  return target;
}

/** Remap private records onto the current profile's native IDs. */
export class BookmarkRemapper {
  constructor(private readonly index: LiveLibraryIndex) {}

  remap(backup: BookmarkBackup): BookmarkBackup {
    // Undo recreates a bookmark under a fresh ID. Its former ID can still
    // carry historical notes, tags and metadata. When this backup already
    // identifies a live owner of the exact URL, keep records for a missing
    // ID inactive instead of merging them into that owner. Never guess a
    // winner when all source IDs are missing.
    const liveUrls = new Set<string>();
    for (const records of [backup.notes, backup.tags, backup.metadata]) {
      for (const { bookmarkId, url } of records) {
        if (this.index.bookmarksById.get(bookmarkId)?.url === url) liveUrls.add(url);
      }
    }
    const claimed = new Map<string, string>();
    const destinations = new Map<string, string>();
    const remapRow = <T extends { bookmarkId: string; url: string }>(row: T): T | undefined => {
      if (liveUrls.has(row.url) && !this.index.bookmarksById.has(row.bookmarkId)) return undefined;
      const live = liveBookmark(this.index, row.bookmarkId, row.url);
      if (!live) return undefined;
      const owner = claimed.get(live.id);
      const previous = destinations.get(row.bookmarkId);
      if ((owner && owner !== row.bookmarkId) || (previous && previous !== live.id)) {
        throw new BackupMatchError("Conflicting bookmark destinations");
      }
      claimed.set(live.id, row.bookmarkId);
      destinations.set(row.bookmarkId, live.id);
      return { ...row, bookmarkId: live.id, url: live.url };
    };

    const folders = new Set<string>();
    const contexts = backup.contexts.map((row) => {
      const live = liveFolder(this.index, row.folderId, row.folderPath);
      if (folders.has(live.id)) throw new BackupMatchError("Conflicting folder destinations");
      folders.add(live.id);
      return { folderId: live.id, context: row.context, folderPath: live.path };
    });

    return {
      ...backup,
      contexts,
      notes: backup.notes.map((row) => remapRow(row) ?? { ...row, paused: true }),
      tags: backup.tags.map((row) => remapRow(row) ?? row),
      metadata: backup.metadata.map((row) => remapRow(row) ?? row),
    };
  }
}
