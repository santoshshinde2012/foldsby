import type { ManagerData } from "./manager";
import type { ManagerBookmark } from "./search";

export function bookmarksInScope(
  data: ManagerData,
  scopeFolderId: string | null,
): ManagerBookmark[] {
  if (scopeFolderId === null) return data.bookmarks;
  const parents = new Map(data.folders.map((folder) => [folder.id, folder.parentId]));
  return data.bookmarks.filter((bookmark) => {
    let id: string | undefined = bookmark.parentId;
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      if (id === scopeFolderId) return true;
      seen.add(id);
      id = parents.get(id);
    }
    return false;
  });
}
