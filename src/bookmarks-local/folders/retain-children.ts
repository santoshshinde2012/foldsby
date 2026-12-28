import type { ManagerFolder } from "../../lib/bookmarks/manager";

// Keep a child in each user folder that would otherwise become empty.
// A populated branch needs a populated child. Applying the same rule at
// every level preserves a path to a bookmark for any subset of moves.
// Never rely on an incoming suggestion, which can be unchecked separately.
export function retainedChildren(
  folders: readonly ManagerFolder[],
  leaving: ReadonlySet<string>,
): Set<string> {
  if (!leaving.size) return new Set();
  const needsPages = new Map<string, boolean>();
  for (const { id, count, totalCount, depth } of folders) {
    if (depth > 0 && !count) needsPages.set(id, totalCount > 0);
  }

  const keep = new Map<string, string>();
  for (const { id, parentId, totalCount } of folders) {
    const populated = needsPages.get(parentId);
    if (populated === undefined || (populated && !totalCount)) continue;
    if (!leaving.has(id)) {
      // An existing child already guarantees the required content.
      needsPages.delete(parentId);
      keep.delete(parentId);
      continue;
    }
    // Keep the choice stable across scans and native reorders.
    const current = keep.get(parentId);
    if (current === undefined || id < current) keep.set(parentId, id);
  }
  return new Set(keep.values());
}
