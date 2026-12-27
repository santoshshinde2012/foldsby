import { getManagerData } from "../../lib/bookmarks/manager";
import { withBookmarkOperation } from "../../lib/bookmarks/operation-lock";
import { peekTidyUndo } from "../../lib/bookmarks/pending-undo";
import { hasConsent } from "../consent";
import { withSaveLock } from "../suggestions/session";
import type { CleanupOperation } from "./cleanup-plan";

interface RemovedFolder {
  id: string;
  title: string;
  parentId: string;
  index: number;
}

interface MovedNode {
  id: string;
  parentId: string;
  index: number;
}

export interface CleanupReceipt {
  created: { key: string; id: string }[];
  moved: MovedNode[];
  removed: RemovedFolder[];
}

async function currentNode(id: string) {
  const [node] = await chrome.bookmarks.get(id);
  if (!node) throw new Error("stale");
  return node;
}

async function applyOperation(
  operation: CleanupOperation,
  created: Map<string, string>,
  receipt: CleanupReceipt,
): Promise<void> {
  if (operation.type === "create") {
    const folder = await chrome.bookmarks.create({
      parentId: operation.parentId,
      title: operation.title,
    });
    created.set(operation.key, folder.id);
    receipt.created.push({ key: operation.key, id: folder.id });
    return;
  }
  if (operation.type === "move") {
    const node = await currentNode(operation.id);
    receipt.moved.push({
      id: node.id,
      parentId: node.parentId!,
      index: node.index ?? 0,
    });
    const parentId = created.get(operation.parentId) ?? operation.parentId;
    await chrome.bookmarks.move(operation.id, { parentId });
    return;
  }
  const node = await currentNode(operation.id);
  const children = await chrome.bookmarks.getChildren(operation.id);
  if (children.length) throw new Error("stale");
  receipt.removed.push({
    id: node.id,
    title: node.title,
    parentId: node.parentId!,
    index: node.index ?? 0,
  });
  await chrome.bookmarks.remove(operation.id);
}

async function rollback(receipt: CleanupReceipt): Promise<void> {
  const restored = new Map<string, string>();
  for (const folder of [...receipt.removed].reverse()) {
    const parentId = restored.get(folder.parentId) ?? folder.parentId;
    const created = await chrome.bookmarks.create({
      parentId,
      index: folder.index,
      title: folder.title,
    });
    restored.set(folder.id, created.id);
  }
  for (const node of [...receipt.moved].reverse()) {
    try {
      const parentId = restored.get(node.parentId) ?? node.parentId;
      await chrome.bookmarks.move(node.id, { parentId, index: node.index });
    } catch {
      /* remaining inverses still run */
    }
  }
  for (const folder of [...receipt.created].reverse()) {
    try {
      const children = await chrome.bookmarks.getChildren(folder.id);
      if (!children.length) await chrome.bookmarks.remove(folder.id);
    } catch {
      /* already gone */
    }
  }
}

export function applyCleanup(operations: readonly CleanupOperation[]): Promise<CleanupReceipt> {
  return withSaveLock(() =>
    withBookmarkOperation(async () => {
      if (!(await hasConsent())) throw new Error("stale");
      if (await peekTidyUndo()) throw new Error("pending");
      await getManagerData();
      const created = new Map<string, string>();
      const receipt: CleanupReceipt = { created: [], moved: [], removed: [] };
      try {
        for (const operation of operations) await applyOperation(operation, created, receipt);
        return receipt;
      } catch (cause) {
        await rollback(receipt);
        throw cause;
      }
    }),
  );
}

export function undoCleanup(receipt: CleanupReceipt): Promise<void> {
  return withSaveLock(() =>
    withBookmarkOperation(async () => {
      if (await peekTidyUndo()) throw new Error("pending");
      const restored = new Map<string, string>();
      for (const folder of receipt.removed) {
        const parentId = restored.get(folder.parentId) ?? folder.parentId;
        const created = await chrome.bookmarks.create({
          parentId,
          index: folder.index,
          title: folder.title,
        });
        restored.set(folder.id, created.id);
      }
      for (const node of [...receipt.moved].reverse()) {
        const parentId = restored.get(node.parentId) ?? node.parentId;
        await chrome.bookmarks.move(node.id, { parentId, index: node.index });
      }
      for (const folder of [...receipt.created].reverse()) {
        const children = await chrome.bookmarks.getChildren(folder.id);
        if (children.length) throw new Error("stale");
        await chrome.bookmarks.remove(folder.id);
      }
    }),
  );
}
