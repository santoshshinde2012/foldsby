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

export const CLEANUP_RECEIPT_KEY = "bookmarks.cleanupReceipt";

async function currentNode(id: string) {
  const [node] = await chrome.bookmarks.get(id);
  if (!node) throw new Error("stale");
  return node;
}

export async function clampBookmarkIndex(parentId: string, index: number): Promise<number> {
  try {
    const children = await chrome.bookmarks.getChildren(parentId);
    if (!Number.isFinite(index) || index < 0) return 0;
    return Math.min(Math.floor(index), children.length);
  } catch {
    return 0;
  }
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

/** Reverse a cleanup receipt: parents first, then original positions. */
export async function invertCleanup(receipt: CleanupReceipt, strict = false): Promise<void> {
  const restored = new Map<string, string>();
  for (const folder of [...receipt.removed].reverse()) {
    const parentId = restored.get(folder.parentId) ?? folder.parentId;
    const index = await clampBookmarkIndex(parentId, folder.index);
    const created = await chrome.bookmarks.create({
      parentId,
      index,
      title: folder.title,
    });
    restored.set(folder.id, created.id);
  }
  for (const node of [...receipt.moved].reverse()) {
    try {
      const parentId = restored.get(node.parentId) ?? node.parentId;
      const index = await clampBookmarkIndex(parentId, node.index);
      await chrome.bookmarks.move(node.id, { parentId, index });
    } catch (cause) {
      if (strict) throw cause;
    }
  }
  for (const folder of [...receipt.created].reverse()) {
    try {
      const children = await chrome.bookmarks.getChildren(folder.id);
      if (children.length) {
        if (strict) throw new Error("stale");
        continue;
      }
      await chrome.bookmarks.remove(folder.id);
    } catch (cause) {
      if (strict) throw cause;
    }
  }
}

export async function persistCleanupReceipt(receipt: CleanupReceipt | null): Promise<void> {
  if (!receipt) {
    await chrome.storage.session.remove(CLEANUP_RECEIPT_KEY);
    return;
  }
  await chrome.storage.session.set({ [CLEANUP_RECEIPT_KEY]: receipt });
}

export async function readCleanupReceipt(): Promise<CleanupReceipt | null> {
  const raw = (await chrome.storage.session.get(CLEANUP_RECEIPT_KEY))[CLEANUP_RECEIPT_KEY];
  if (!raw || typeof raw !== "object") return null;
  const receipt = raw as CleanupReceipt;
  if (
    !Array.isArray(receipt.created) ||
    !Array.isArray(receipt.moved) ||
    !Array.isArray(receipt.removed)
  ) {
    return null;
  }
  return receipt;
}

export function applyCleanup(operations: readonly CleanupOperation[]): Promise<CleanupReceipt> {
  return withSaveLock(() =>
    withBookmarkOperation(async () => {
      if (!(await hasConsent())) throw new Error("stale");
      if (await peekTidyUndo()) throw new Error("pending");
      const created = new Map<string, string>();
      const receipt: CleanupReceipt = { created: [], moved: [], removed: [] };
      try {
        for (const operation of operations) await applyOperation(operation, created, receipt);
        await persistCleanupReceipt(receipt);
        return receipt;
      } catch (cause) {
        await invertCleanup(receipt, false);
        throw cause;
      }
    }),
  );
}

export function undoCleanup(receipt: CleanupReceipt): Promise<void> {
  return withSaveLock(() =>
    withBookmarkOperation(async () => {
      if (await peekTidyUndo()) throw new Error("pending");
      await invertCleanup(receipt, true);
      await persistCleanupReceipt(null);
    }),
  );
}
