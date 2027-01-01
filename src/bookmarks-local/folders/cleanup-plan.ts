import { retainedChildren } from "./retain-children";
import type { ManagerData, ManagerFolder } from "../../lib/bookmarks/manager";
import type { ReviewRow } from "./cleanup";
import { editable } from "./refactor-plan";

export type CleanupOperation =
  | { type: "move"; id: string; parentId: string }
  | { type: "create"; key: string; parentId: string; title: string; native?: true; mixed?: true }
  | { type: "remove"; id: string };

export interface CleanupPlan {
  operations: CleanupOperation[];
  removesEmpty: boolean;
}

function folderMap(data: ManagerData): Map<string, ManagerFolder> {
  return new Map(data.folders.map((folder) => [folder.id, folder]));
}

function childIndex(data: ManagerData) {
  const byParent = new Map<string, string[]>();
  for (const item of [...data.folders, ...data.bookmarks]) {
    const ids = byParent.get(item.parentId) ?? [];
    ids.push(item.id);
    byParent.set(item.parentId, ids);
  }
  return (id: string) => byParent.get(id) ?? [];
}

function assertEditable(folder: ManagerFolder | undefined): asserts folder is ManagerFolder {
  if (!folder || !editable(folder)) throw new Error("protected");
}

/** Turn reviewed cleanup suggestions into native bookmark operations. */
export function planCleanup(
  data: ManagerData,
  rows: readonly ReviewRow[],
  selected: ReadonlySet<string>,
): CleanupPlan {
  const folders = folderMap(data);
  const childrenOf = childIndex(data);
  const operations: CleanupOperation[] = [];
  const empty = new Set<string>();
  const sources = new Set<string>();
  const targets = new Set<string>();
  let removesEmpty = false;
  for (const row of rows) {
    if (row.kind === "semantic" || !selected.has(row.source)) continue;
    for (const id of [row.source, ...("companions" in row ? row.companions : [])]) {
      if (sources.has(id)) throw new Error("stale");
      sources.add(id);
    }
    const source = folders.get(row.source);
    assertEditable(source);
    if (row.kind === "empty") {
      empty.add(source.id);
      if (source.count || childrenOf(source.id).length) throw new Error("stale");
      operations.push({ type: "remove", id: source.id });
      removesEmpty = true;
      continue;
    }
    if ("name" in row) {
      const parent = folders.get(source.parentId);
      if (
        !parent ||
        parent.syncing !== source.syncing ||
        parent.unmodifiable ||
        parent.folderType === "managed"
      )
        throw new Error("stale");
      const key = `new:${row.source}`;
      operations.push({ type: "create", key, parentId: source.parentId, title: row.name });
      for (const id of [row.source, ...row.companions]) {
        const companion = folders.get(id);
        assertEditable(companion);
        if (companion.parentId !== parent.id || companion.syncing !== source.syncing)
          throw new Error("stale");
        operations.push({ type: "move", id, parentId: key });
      }
      continue;
    }
    if ("target" in row) {
      targets.add(row.target);
      const target = folders.get(row.target);
      assertEditable(target);
      const parentTarget = row.kind !== "merge" && target.id === source.parentId;
      if (
        target.id === source.id ||
        target.syncing !== source.syncing ||
        (!parentTarget && target.parentId !== source.parentId)
      )
        throw new Error("stale");
      const children = childrenOf(source.id);
      // Every source offered by the engine is a leaf. Never move an
      // unreviewed subtree or additional pages under a one-page approval.
      if (
        !children.length ||
        children.some((id) => folders.has(id)) ||
        (row.kind !== "merge" && children.length !== 1)
      )
        throw new Error("stale");
      for (const id of children) operations.push({ type: "move", id, parentId: target.id });
      operations.push({ type: "remove", id: source.id });
      removesEmpty = true;
    }
  }
  // A selected destination must survive every other selected row.
  for (const id of targets) if (sources.has(id)) throw new Error("stale");
  if (retainedChildren(data.folders, empty).size) throw new Error("stale");
  return { operations, removesEmpty };
}
