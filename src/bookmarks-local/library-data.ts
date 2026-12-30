import { getManagerData, type ManagerData } from "../lib/bookmarks/manager";
import {
  getBookmarkKnowledgeReview,
  type BookmarkKnowledgeReviewItem,
} from "../lib/bookmarks/knowledge";
import { inheritedContexts, readContexts } from "../lib/bookmarks/folder-context";
import { BOOKMARK_DATA_KEYS } from "../lib/bookmarks/data-keys";
import { PRIVATE_REVISION_KEY } from "../lib/bookmarks/collection-store";
import {
  metadataSearchText,
  readPageMetadata,
  type PageMetadataRecord,
} from "../lib/bookmarks/page-metadata";
import { readBookmarkTags, type BookmarkTagRecord } from "../lib/bookmarks/tags";

import type { Topic } from "../lib/bookmarks/topic-catalog";
import { readTopics } from "../lib/bookmarks/topic-store";
import { withLinkContext } from "./link-context";
import { withTopics } from "../lib/bookmarks/topic-index";

export interface LibraryData extends ManagerData {
  topics?: readonly Topic[];
  paused: BookmarkKnowledgeReviewItem[];
  contexts: ReadonlyMap<string, string>;
}

interface PrivateSnapshot {
  topics: Topic[];
  notes: BookmarkKnowledgeReviewItem[];
  contexts: ReadonlyMap<string, string>;
  tags: BookmarkTagRecord[];
  metadata: PageMetadataRecord[];
}

function restatusNotes(
  notes: readonly BookmarkKnowledgeReviewItem[],
  bookmarks: ManagerData["bookmarks"],
): BookmarkKnowledgeReviewItem[] {
  const liveById = new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark]));
  return notes.map((record) => {
    const bookmark = liveById.get(record.bookmarkId);
    return {
      ...record,
      status: !bookmark
        ? "deleted"
        : !record.paused && bookmark.url === record.url
          ? "live"
          : "changed",
      ...(bookmark
        ? {
            currentUrl: bookmark.url,
            title: bookmark.title.trim() || bookmark.host || bookmark.url,
            folderPath: bookmark.folderPath,
          }
        : {}),
    };
  });
}

const snapshots = new WeakMap<LibraryData, PrivateSnapshot>();

function foldersKey(data: ManagerData): string {
  return data.folders.map((folder) => folder.id).join(",");
}

async function readPrivate(
  data: ManagerData,
  previous?: LibraryData | null,
): Promise<PrivateSnapshot> {
  const cached = previous ? snapshots.get(previous) : undefined;
  if (cached && previous && foldersKey(previous) === foldersKey(data)) {
    return { ...cached, notes: restatusNotes(cached.notes, data.bookmarks) };
  }
  const [notes, contexts, tags, metadata, topics] = await Promise.all([
    getBookmarkKnowledgeReview(data.bookmarks),
    readContexts(data.folders),
    readBookmarkTags(),
    readPageMetadata(),
    readTopics(),
  ]);
  return { notes, contexts, tags, metadata, topics };
}

// A delayed native notification can arrive after an explicit refresh has
// already loaded the same tree. Keep the review and its selections mounted
// in that case. Private storage changes always bypass this fast path.
function sameNativeTree(before: ManagerData, next: ManagerData): boolean {
  return (
    before.folders.length === next.folders.length &&
    before.bookmarks.length === next.bookmarks.length &&
    next.folders.every((folder, i) => {
      const old = before.folders[i]!;
      return (
        folder.id === old.id &&
        folder.parentId === old.parentId &&
        folder.name === old.name &&
        folder.untitled === old.untitled &&
        folder.syncing === old.syncing &&
        folder.unmodifiable === old.unmodifiable &&
        folder.folderType === old.folderType
      );
    }) &&
    next.bookmarks.every((page, i) => {
      const old = before.bookmarks[i]!;
      return (
        page.id === old.id &&
        page.parentId === old.parentId &&
        page.unmodifiable === old.unmodifiable &&
        page.title === old.title &&
        page.url === old.url &&
        page.dateAdded === old.dateAdded
      );
    })
  );
}

export async function loadLibrary(previous?: LibraryData | null): Promise<LibraryData> {
  const data = await getManagerData();
  if (previous && snapshots.has(previous) && sameNativeTree(previous, data)) return previous;
  const snapshot = await readPrivate(data, previous);
  const { notes, contexts, tags, metadata, topics } = snapshot;
  const inherited = inheritedContexts(data.folders, contexts);
  const live = new Map(notes.filter((n) => n.status === "live").map((n) => [n.bookmarkId, n.note]));
  const liveById = new Map(data.bookmarks.map((bookmark) => [bookmark.id, bookmark]));
  const tagMap = new Map(
    tags
      .filter((row) => liveById.get(row.bookmarkId)?.url === row.url)
      .map((row) => [row.bookmarkId, row.tags]),
  );
  const metaMap = new Map(
    metadata
      .filter((row) => liveById.get(row.bookmarkId)?.url === row.url)
      .map((row) => [row.bookmarkId, metadataSearchText(row)]),
  );
  const library = {
    folders: data.folders,
    contexts,
    topics,
    bookmarks: withLinkContext(
      withTopics(
        data.bookmarks.map((bookmark) => {
          const note = live.get(bookmark.id);
          const folderContext = inherited.get(bookmark.parentId);
          const bookmarkTags = tagMap.get(bookmark.id);
          const pageMeta = metaMap.get(bookmark.id);
          if (!note && !folderContext && !bookmarkTags && !pageMeta) return bookmark;
          return {
            ...bookmark,
            ...(note ? { note } : {}),
            ...(folderContext ? { folderContext } : {}),
            ...(bookmarkTags?.length ? { tags: bookmarkTags } : {}),
            ...(pageMeta ? { pageMeta } : {}),
          };
        }),
        topics,
      ),
    ),
    paused: notes.filter((n) => n.status !== "live"),
  };
  snapshots.set(library, snapshot);
  return library;
}

export function libraryChanged(changes: Record<string, chrome.storage.StorageChange>): boolean {
  return (
    !!changes[PRIVATE_REVISION_KEY] || Object.values(BOOKMARK_DATA_KEYS).some((key) => changes[key])
  );
}
