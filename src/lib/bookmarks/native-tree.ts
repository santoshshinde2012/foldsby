/** Native identity/protection fields must survive every projection of Chrome's
 * tree. A permanent folder cannot itself be changed, but its children remain
 * writable unless `unmodifiable` protects the subtree. */
export type NativeBookmarkMetadata = Partial<
  Pick<chrome.bookmarks.BookmarkTreeNode, "folderType" | "syncing" | "unmodifiable">
>;

export function nativeBookmarkMetadata(
  node: NativeBookmarkMetadata,
  inheritedProtection?: NativeBookmarkMetadata["unmodifiable"],
): NativeBookmarkMetadata {
  const unmodifiable =
    node.unmodifiable ??
    inheritedProtection ??
    (node.folderType === "managed" ? "managed" : undefined);
  return {
    ...(node.folderType !== undefined ? { folderType: node.folderType } : {}),
    ...(node.syncing !== undefined ? { syncing: node.syncing } : {}),
    ...(unmodifiable !== undefined ? { unmodifiable } : {}),
  };
}
