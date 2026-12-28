import type { ManagerFolder } from "../../lib/bookmarks/manager";

/** Review filing should leave a bookmark in each user-created source
 * subtree. Chrome's permanent roots are also default save locations. */
export function canSuggestFrom(source: ManagerFolder): boolean {
  return (source.depth === 0 && source.parentId === "0") || source.totalCount > 1;
}

/** Filing deeper within the source preserves its last bookmarked page.
 * Missing or cyclic ancestry does not establish a descendant destination. */
export function withinSource(
  sourceId: string,
  destination: ManagerFolder,
  folders: ReadonlyMap<string, ManagerFolder>,
): boolean {
  const seen = new Set<string>();
  let parent = folders.get(destination.parentId);
  while (parent && !seen.has(parent.id)) {
    if (parent.id === sourceId) return true;
    seen.add(parent.id);
    parent = folders.get(parent.parentId);
  }
  return false;
}
