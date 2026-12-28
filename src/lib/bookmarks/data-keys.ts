/** Local extension data, separate from Chrome's native bookmarks. */
export const BOOKMARK_DATA_KEYS = {
  knowledge: "bookmarks.knowledge",
  contexts: "bookmarks.folderContexts",
  rules: "bookmarks.rules",
  tags: "bookmarks.tags",
  metadata: "bookmarks.pageMetadata",
} as const;

export const IDB_COLLECTION_KEYS = new Set<string>([
  BOOKMARK_DATA_KEYS.knowledge,
  BOOKMARK_DATA_KEYS.tags,
  BOOKMARK_DATA_KEYS.metadata,
]);

/** Shared by individual collection operations and the all-collection restore. */
export const COLLECTION_LOCKS = {
  knowledge: "foldsby-bookmark-knowledge",
  contexts: "foldsby-folder-contexts",
  rules: "foldsby-bookmarks-store",
  tags: "foldsby-bookmark-tags",
  metadata: "foldsby-page-metadata",
} as const satisfies Record<keyof typeof BOOKMARK_DATA_KEYS, string>;
