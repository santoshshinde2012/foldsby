import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { canonicalBookmarkUrl } from "../../lib/bookmarks/dupes";
import { normalizeFolderName } from "../../shared/bookmarks";
import { isCollectionName, collectionForTopic } from "./collection-topics";
import { siblingKey } from "./refactor-plan";
import { retainedChildren } from "./retain-children";
import { singleSignals } from "./single-signals";
import { singletonPathAllowed } from "./singleton-path";
import type { CleanupLibrary } from "./cleanup-signals";
import type { CleanupOperation, CleanupPlan } from "./cleanup-plan";
import type { SmartCollection } from "./smart-collections";

export interface NativeCollection {
  name: string;
  parentId: string;
  crossRoot: boolean;
  members: { id: string; topic: string }[];
}

// Walk actual parent IDs, not display paths (folder names may contain '/').
function ancestors(folder: ManagerFolder, byId: ReadonlyMap<string, ManagerFolder>) {
  const path: ManagerFolder[] = [];
  let parent = byId.get(folder.parentId);
  while (parent) {
    path.push(parent);
    if (parent.depth === 0) break;
    parent = byId.get(parent.parentId);
  }
  return path.reverse();
}

// Keep siblings together at their nearest common ancestor. For groups
// spanning the two desktop roots, minimize crossings. A tie must not add
// a new top-level item to the bookmarks bar.
function destination(paths: ManagerFolder[][]) {
  const first = paths[0]!;
  const roots = new Map<ManagerFolder, number>();
  for (const path of paths) {
    const root = path[0]!;
    roots.set(root, (roots.get(root) ?? 0) + 1);
  }
  if (roots.size === 1) {
    let parent = first[0]!;
    for (const [i, folder] of first.entries()) {
      if (!paths.every((path) => path[i] === folder)) break;
      parent = folder;
    }
    return { parent, crossRoot: false };
  }
  const bar = [...roots.keys()].find((f) => f.folderType === "bookmarks-bar");
  const other = [...roots.keys()].find((f) => f.folderType === "other");
  if (!bar || !other || roots.size !== 2) return;
  return { parent: roots.get(bar)! > roots.get(other)! ? bar : other, crossRoot: true };
}

function policy(data: CleanupLibrary, names: readonly string[]) {
  const folders = new Map(data.folders.map((f) => [f.id, f]));
  const parents = new Set(data.folders.map((f) => f.parentId));
  const pages = new Map(data.bookmarks.map((b) => [b.parentId, b]));
  const allowed = singletonPathAllowed(folders, data.contexts, names);
  const key = (id: string, label: string) => JSON.stringify([id, normalizeFolderName(label)]);
  const existing = new Set(data.folders.map((f) => key(f.parentId, f.name)));

  function locate(name: string, ids: readonly string[]) {
    if (ids.length < 2 || !isCollectionName(name)) return;
    const labels = new Set<string>(),
      sites = new Set<string>(),
      urls = new Set<string>();
    const paths: ManagerFolder[][] = [];
    const normalized = normalizeFolderName(name);
    for (const id of ids) {
      const f = folders.get(id),
        page = pages.get(id);
      if (
        !f ||
        f.count !== 1 ||
        f.totalCount !== 1 ||
        parents.has(id) ||
        !allowed(id, name) ||
        !page ||
        page.unmodifiable
      )
        return;
      const signals = singleSignals(page);
      if (!signals) return;
      sites.add(signals.domain.split(".").slice(-2).join("."));
      const url = canonicalBookmarkUrl(page.url);
      const label = siblingKey({ id, name: f.name, parentId: name });
      if (labels.has(label) || urls.has(url)) return;
      urls.add(url);
      labels.add(label);
      // The path guard has already checked depth, root and store consistency.
      const path = ancestors(f, folders);
      if (paths.length && path[0]!.syncing !== paths[0]![0]!.syncing) return;
      if ([f, ...path].some((node) => normalizeFolderName(node.name) === normalized)) return;
      paths.push(path);
    }
    if (sites.size < 2) return;
    const location = destination(paths);
    if (!location || existing.has(key(location.parent.id, name))) return;
    return { parentId: location.parent.id, crossRoot: location.crossRoot };
  }
  // A moved child is replaced in place only when the wrapper goes in
  // that very parent. Never count a different optional group as a replacement.
  function reserved(groups: readonly { parentId: string; ids: string[] }[]) {
    const leaving = new Set<string>();
    for (const { parentId, ids } of groups)
      for (const id of ids) if (folders.get(id)!.parentId !== parentId) leaving.add(id);
    return retainedChildren(data.folders, leaving);
  }
  return { locate, reserved };
}

export async function nativeCollections(
  data: CleanupLibrary,
  groups: readonly SmartCollection[],
  learnedNames: readonly string[] = [],
  checkpoint?: () => Promise<void>,
): Promise<NativeCollection[]> {
  if (!groups.length) return [];
  await checkpoint?.();
  const { locate, reserved } = policy(data, learnedNames);
  const result: NativeCollection[] = [];
  for (const { name, members } of groups) {
    await checkpoint?.();
    if (!members.every((m) => collectionForTopic(m.topic) === name)) continue;
    const target = locate(
      name,
      members.map((m) => m.id),
    );
    if (target)
      result.push({ name, ...target, members: members.map(({ id, topic }) => ({ id, topic })) });
  }
  const keep = reserved(
    result.map((g) => ({ parentId: g.parentId, ids: g.members.map((m) => m.id) })),
  );
  return result.filter((g) => !g.members.some((m) => keep.has(m.id)));
}

function stale(): never {
  throw new Error("stale");
}

// This is a distinct, move-only approval. Reconstruct every group from
// its operations, then recheck the same policy under the apply lock.
export function validateNativeOperations(
  data: CleanupLibrary,
  operations: readonly CleanupOperation[],
  learnedNames: readonly string[],
) {
  const { locate, reserved } = policy(data, learnedNames);
  const selected = new Set<string>(),
    destinations = new Set<string>();
  const groups: { parentId: string; ids: string[]; crossRoot: boolean }[] = [];
  for (let i = 0; i < operations.length;) {
    const create = operations[i++]!;
    if (create.type !== "create" || !create.native) stale();
    const ids: string[] = [];
    while (i < operations.length) {
      const move = operations[i]!;
      if (move.type === "create") break;
      if (move.type !== "move" || move.parentId !== create.key || selected.has(move.id)) stale();
      ids.push(move.id);
      selected.add(move.id);
      i++;
    }
    const target = locate(create.title, ids);
    const path = JSON.stringify([create.parentId, create.title]);
    if (
      !target ||
      target.parentId !== create.parentId ||
      create.key !== "native:" + ids[0] ||
      destinations.has(path)
    )
      stale();
    destinations.add(path);
    groups.push({ ...target, ids });
  }
  if (reserved(groups).size) stale();
  return groups;
}

export function planNativeCollections(
  data: CleanupLibrary,
  chosen: readonly NativeCollection[],
): CleanupPlan {
  const operations: CleanupOperation[] = [];
  for (const { name, parentId, members } of chosen) {
    if (!members.length || !members.every((m) => collectionForTopic(m.topic) === name)) stale();
    const key = "native:" + members[0]!.id;
    operations.push({ type: "create", native: true, key, parentId, title: name });
    for (const { id } of members) operations.push({ type: "move", id, parentId: key });
  }
  const groups = validateNativeOperations(data, operations, []);
  if (groups.some((g, i) => g.crossRoot !== chosen[i]!.crossRoot)) stale();
  return { operations, removesEmpty: false };
}
