import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { normalizeFolderName } from "../../shared/bookmarks";
import { eligibleDestination } from "../suggestions/eligibility";

// Check both the current and proposed names against the name-based filing
// ledger. A personal keyword or learned ancestor protects that entire path.
export function singletonPathAllowed(
  byId: ReadonlyMap<string, ManagerFolder>,
  contexts: ReadonlyMap<string, string>,
  learnedNames: readonly string[],
) {
  const protectedNames = new Set(learnedNames.map(normalizeFolderName));
  return (id: string, proposed: string) => {
    let node = byId.get(id);
    if (!node || !eligibleDestination(node) || protectedNames.has(normalizeFolderName(proposed)))
      return false;
    while (node.depth > 0) {
      if (
        node.unmodifiable ||
        contexts.has(node.id) ||
        protectedNames.has(normalizeFolderName(node.name))
      )
        return false;
      const parent = byId.get(node.parentId);
      if (!parent || parent.depth + 1 !== node.depth || parent.syncing !== node.syncing)
        return false;
      node = parent;
    }
    return node.parentId === "0" && !node.unmodifiable && node.folderType !== "managed";
  };
}
