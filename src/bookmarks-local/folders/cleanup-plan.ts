import type { ManagerData, ManagerFolder } from "../../lib/bookmarks/manager";
import type { ReviewRow } from "./cleanup";
import { editable } from "./refactor-plan";

export type CleanupOperation =
  | { type: "move"; id: string; parentId: string }
  | { type: "create"; key: string; parentId: string; title: string }
  | { type: "remove"; id: string };

export interface CleanupPlan {
  operations: CleanupOperation[];
  removesEmpty: boolean;
}

function folderMap(data: ManagerData): Map<string, ManagerFolder> {
  return new Map(data.folders.map((folder) => [folder.id, folder]));
}

function childrenOf(data: ManagerData, folderId: string): string[] {
  return [
    ...data.folders.filter((folder) => folder.parentId === folderId).map((folder) => folder.id),
    ...data.bookmarks
      .filter((bookmark) => bookmark.parentId === folderId)
      .map((bookmark) => bookmark.id),
  ];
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
  const operations: CleanupOperation[] = [];
  let removesEmpty = false;
  for (const row of rows) {
    if (row.kind === "semantic" || !selected.has(row.source)) continue;
    const source = folders.get(row.source);
    assertEditable(source);
    if (row.kind === "empty") {
      if (source.count || childrenOf(data, source.id).length) throw new Error("stale");
      operations.push({ type: "remove", id: source.id });
      removesEmpty = true;
      continue;
    }
    if ("name" in row) {
      const parent = folders.get(source.parentId);
      if (!parent) throw new Error("stale");
      const key = `new:${row.source}`;
      operations.push({ type: "create", key, parentId: source.parentId, title: row.name });
      for (const id of [row.source, ...row.companions]) {
        assertEditable(folders.get(id));
        operations.push({ type: "move", id, parentId: key });
      }
      continue;
    }
    if ("target" in row) {
      const target = folders.get(row.target);
      assertEditable(target);
      if (row.kind === "merge") {
        for (const id of childrenOf(data, source.id))
          operations.push({ type: "move", id, parentId: target.id });
        operations.push({ type: "remove", id: source.id });
        removesEmpty = true;
        continue;
      }
      for (const bookmark of data.bookmarks.filter((item) => item.parentId === source.id)) {
        operations.push({ type: "move", id: bookmark.id, parentId: target.id });
      }
      if (!data.folders.some((folder) => folder.parentId === source.id)) {
        operations.push({ type: "remove", id: source.id });
        removesEmpty = true;
      }
    }
  }
  return { operations, removesEmpty };
}
