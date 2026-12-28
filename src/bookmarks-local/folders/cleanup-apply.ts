import { getManagerData } from "../../lib/bookmarks/manager";
import { readContexts } from "../../lib/bookmarks/folder-context";
import { learnedFolderNames } from "../../lib/bookmarks/db";
import { normalizeFolderName } from "../../shared/bookmarks";
import { withBookmarkOperation } from "../../lib/bookmarks/operation-lock";
import { peekTidyUndo } from "../../lib/bookmarks/pending-undo";
import { pendingDeletionParents } from "../duplicate-undo";
import { hasConsent } from "../consent";
import { withSaveLock } from "../suggestions/session";
import type { CleanupOperation } from "./cleanup-plan";
import type { CleanupLibrary } from "./cleanup-signals";
import { checkReviewedTree } from "./refactor";
import { checkUndo, currentNode, invertCleanup } from "./cleanup-undo";
import { identity, readCleanupReceipt, saveReceipt, type CleanupReceipt } from "./cleanup-receipt";

function exclusive<T>(action: () => Promise<T>) {
  return withSaveLock(() =>
    withBookmarkOperation(async () => {
      if (!(await hasConsent())) throw new Error("stale");
      return action();
    }),
  );
}

async function prepare(review: CleanupLibrary, operations: readonly CleanupOperation[]) {
  if (!operations.length || (await peekTidyUndo()) || (await readCleanupReceipt()))
    throw new Error("pending");
  const folders = new Map(review.folders.map((folder) => [folder.id, folder]));
  const pages = new Map(review.bookmarks.map((page) => [page.id, page]));
  const [live, contexts, parents, names] = await Promise.all([
    getManagerData(),
    readContexts(review.folders),
    pendingDeletionParents(),
    learnedFolderNames(),
  ]);
  checkReviewedTree(live, folders, review.bookmarks);
  if (
    contexts.size !== review.contexts.size ||
    [...contexts].some(([id, value]) => value !== review.contexts.get(id))
  )
    throw new Error("stale");
  const learned = new Set(names.map(normalizeFolderName));
  const memberships = new Map<string, Set<string>>();
  for (const step of operations) {
    if (step.type === "create") continue;
    if (step.type === "remove" && parents.has(step.id)) throw new Error("pending");
    const folder = folders.get(step.id);
    if (step.type === "remove" && folder && folder.depth > 1)
      memberships.set(folder.parentId, new Set());
    if (folder && (contexts.has(step.id) || learned.has(normalizeFolderName(folder.name))))
      throw new Error("stale");
  }

  // Only track parents at risk of losing their last child. Advance their
  // expected membership with each successful operation in this batch.
  if (memberships.size) {
    for (const child of folders.values()) memberships.get(child.parentId)?.add(child.id);
    for (const child of pages.values()) memberships.get(child.parentId)?.add(child.id);
  }

  // Chrome permits siblings with identical titles. A merge must be able
  // to restore that exact state without accepting a later name collision.
  const groups = new Map<string, string[]>();
  for (const f of folders.values()) {
    const key = JSON.stringify([f.parentId, f.untitled ? "" : f.name]);
    const peers = groups.get(key) ?? [];
    peers.push(f.id);
    groups.set(key, peers);
  }

  const checked = async (id: string) => {
    const node = await currentNode(id);
    const folder = folders.get(id);
    const page = pages.get(id);
    if (folder) {
      if (
        node.url !== undefined ||
        node.parentId !== folder.parentId ||
        node.title !== (folder.untitled ? "" : folder.name) ||
        node.syncing !== folder.syncing
      )
        throw new Error("stale");
    } else if (
      !page ||
      page.url !== node.url ||
      page.title !== node.title ||
      page.parentId !== node.parentId ||
      page.dateAdded !== (node.dateAdded ?? 0)
    )
      throw new Error("stale");
    const peers = folder ? groups.get(JSON.stringify([node.parentId, node.title])) : undefined;
    return {
      node,
      peers: peers && peers.length > 1 ? peers.filter((peer) => peer !== node.id) : undefined,
    };
  };
  return { checked, memberships };
}

async function execute(
  step: CleanupOperation,
  receipt: CleanupReceipt,
  created: Map<string, string>,
  { checked, memberships }: Awaited<ReturnType<typeof prepare>>,
) {
  if (step.type === "create") {
    await checked(step.parentId);
    const children = await chrome.bookmarks.getChildren(step.parentId);
    if (children.some((child) => !child.url && child.title === step.title))
      throw new Error("stale");
    const folder = await chrome.bookmarks.create({ parentId: step.parentId, title: step.title });
    memberships.get(step.parentId)?.add(folder.id);
    created.set(step.key, folder.id);
    receipt.created.push({ id: folder.id, parentId: step.parentId, title: step.title });
    return;
  }
  const target = step.type === "move" ? created.get(step.parentId) : undefined;
  if (step.type === "move" && !target) await checked(step.parentId);
  const { node, peers } = await checked(step.id);
  if (!node.parentId || node.parentId === "0" || node.folderType) throw new Error("protected");
  const previous = { id: node.id, parentId: node.parentId, index: node.index ?? 0 };
  if (step.type === "move") {
    const destination = target ?? step.parentId;
    const signature = await identity(node);
    await chrome.bookmarks.move(node.id, { parentId: destination });
    memberships.get(destination)?.add(node.id);
    receipt.moved.push({ ...previous, destination, identity: signature });
  } else {
    if (node.url !== undefined || (await chrome.bookmarks.getChildren(node.id)).length)
      throw new Error("stale");
    const expected = memberships.get(node.parentId);
    if (expected) {
      const siblings = await chrome.bookmarks.getChildren(node.parentId);
      if (
        expected.size < 2 ||
        !expected.has(node.id) ||
        siblings.length !== expected.size ||
        siblings.some((child) => !expected.has(child.id))
      )
        throw new Error("stale");
    }
    await chrome.bookmarks.remove(node.id);
    receipt.removed.push({ ...previous, title: node.title, ...(peers ? { peers } : {}) });
  }
  memberships.get(node.parentId)?.delete(node.id);
}

export function applyCleanup(
  operations: readonly CleanupOperation[],
  review: CleanupLibrary,
): Promise<CleanupReceipt> {
  return exclusive(async () => {
    const prepared = await prepare(review, operations);
    const receipt: CleanupReceipt = {
      token: crypto.randomUUID(),
      created: [],
      removed: [],
      moved: [],
    };
    const created = new Map<string, string>();
    try {
      for (const step of operations) await execute(step, receipt, created, prepared);
      await saveReceipt(receipt);
      return receipt;
    } catch (cause) {
      try {
        await invertCleanup(receipt);
      } catch (rollback) {
        await saveReceipt(receipt);
        throw new Error("rollback-incomplete", { cause: rollback });
      }
      throw cause;
    }
  });
}

// A receipt is owned by the whole browser session. A stale library tab
// cannot undo a different batch or discard its recovery information.
export function finishCleanup(expected: CleanupReceipt, undo: boolean): Promise<void> {
  return exclusive(async () => {
    const receipt = await readCleanupReceipt();
    if (!receipt || receipt.token !== expected.token) throw new Error("stale");
    if (undo) {
      if (await peekTidyUndo()) throw new Error("pending");
      await checkUndo(receipt);
      try {
        await invertCleanup(receipt);
      } catch (cause) {
        await saveReceipt(receipt);
        throw cause;
      }
    }
    await saveReceipt(null);
  });
}
