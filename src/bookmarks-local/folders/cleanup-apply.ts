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
import { validateNativeOperations } from "./native-collections";
import { validateMixedOperations } from "./mixed-groups";
import { checkReviewedTree } from "./refactor";
import { singletonPathAllowed } from "./singleton-path";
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

type Node = chrome.bookmarks.BookmarkTreeNode;
type Collection = Extract<CleanupOperation, { type: "create" }>;

function sameChildren(nodes: readonly Node[], expected?: ReadonlySet<string>) {
  return nodes.length === expected?.size && nodes.every((node) => expected.has(node.id));
}

function hasCollection(children: readonly Node[], name: string, except?: string) {
  const key = normalizeFolderName(name);
  return children.some(
    (child) =>
      child.id !== except && child.url === undefined && normalizeFolderName(child.title) === key,
  );
}

// A remaining empty folder is not an anchor for a previously populated
// branch. Read the subtree only when no direct page can prove it.
async function retainsPage(parentId: string, leaving: string, siblings: readonly Node[]) {
  if (siblings.length < 2) return false;
  if (siblings.some((sibling) => sibling.url)) return true;
  const [parent] = await chrome.bookmarks.getSubTree(parentId);
  const populated = (node: Node): boolean => !!node.url || !!node.children?.some(populated);
  return parent?.children?.some((child) => child.id !== leaving && populated(child));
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
  const native = operations.some((step) => step.type === "create" && step.native);
  const mixed = operations.some((step) => step.type === "create" && step.mixed);
  if (native && mixed) throw new Error("stale");
  if (native) validateNativeOperations({ ...live, contexts }, operations, names);
  if (mixed) validateMixedOperations({ ...live, contexts }, operations, names);
  const learned = new Set(names.map(normalizeFolderName));
  // A new rule can protect a proposed collection or any ancestor without
  // changing the native tree. Validate the entire plan before creating it.
  const pathAllowed = singletonPathAllowed(folders, contexts, names);
  const collections = new Map<string, Collection>();
  const memberships = new Map<string, Set<string>>();
  const groupSizes = new Map<string, number>();
  const moved = new Set<string>();
  for (const step of operations) {
    if (step.type === "create") {
      if (collections.has(step.key) || !step.title.trim()) throw new Error("stale");
      if (step.mixed && parents.has(step.parentId)) throw new Error("pending");
      collections.set(step.key, step);
      groupSizes.set(step.key, 0);
      memberships.set(step.parentId, new Set());
      continue;
    }
    const folder = folders.get(step.id);
    if (folder && parents.has(step.id)) throw new Error("pending");
    const collection = step.type === "move" && collections.get(step.parentId);
    if (collection) {
      if (moved.has(step.id)) throw new Error("stale");
      moved.add(step.id);
      groupSizes.set(collection.key, groupSizes.get(collection.key)! + 1);
      if (collection.mixed) {
        const page = pages.get(step.id);
        if (!page || page.unmodifiable || page.parentId !== collection.parentId)
          throw new Error("stale");
        continue;
      }
      if (
        !folder ||
        !folder.count ||
        (!collection.native &&
          (folder.parentId !== collection.parentId || !pathAllowed(step.id, collection.title)))
      )
        throw new Error("stale");
      memberships.set(folder.parentId, new Set());
      memberships.set(folder.id, new Set());
    } else if (folder && step.type === "move") {
      // Only individual pages can move directly into an existing folder.
      throw new Error("stale");
    }
    if (step.type === "remove" && folder && folder.depth > 1)
      memberships.set(folder.parentId, new Set());
    if (folder && (contexts.has(step.id) || learned.has(normalizeFolderName(folder.name))))
      throw new Error("stale");
  }

  // A truncated plan cannot create an empty or one-member wrapper, even
  // when an earlier merge would otherwise be ready to run.
  for (const size of groupSizes.values()) if (size < 2) throw new Error("stale");

  // Track the affected branches, advancing the expected membership only
  // after successful writes so our own changes do not count as conflicts.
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

  const verifyPage = (node: Node, destination?: string) => {
    const page = pages.get(node.id);
    if (
      !page ||
      node.unmodifiable ||
      (mixed && node.syncing !== folders.get(page.parentId)?.syncing) ||
      page.url !== node.url ||
      page.title !== node.title ||
      (destination ?? page.parentId) !== node.parentId ||
      page.dateAdded !== (node.dateAdded ?? 0)
    )
      throw new Error("stale");
  };
  const checked = async (id: string) => {
    const node = await currentNode(id);
    const folder = folders.get(id);
    if (folder) {
      if (
        node.url !== undefined ||
        node.parentId !== folder.parentId ||
        node.title !== (folder.untitled ? "" : folder.name) ||
        node.syncing !== folder.syncing ||
        ((native || mixed) && node.folderType !== folder.folderType)
      )
        throw new Error("stale");
    } else verifyPage(node);
    const peers = folder ? groups.get(JSON.stringify([node.parentId, node.title])) : undefined;
    return {
      node,
      peers: peers && peers.length > 1 ? peers.filter((peer) => peer !== node.id) : undefined,
    };
  };
  const checkWrapper = (
    collection: Collection,
    wrapper: Node,
    siblings: readonly Node[],
    members: readonly Node[],
    syncing: boolean | undefined,
  ) => {
    if (
      wrapper.parentId !== collection.parentId ||
      wrapper.title !== collection.title ||
      wrapper.url !== undefined ||
      wrapper.folderType ||
      wrapper.syncing !== syncing ||
      !sameChildren(siblings, memberships.get(collection.parentId)) ||
      hasCollection(siblings, collection.title, wrapper.id) ||
      !sameChildren(members, memberships.get(wrapper.id))
    )
      throw new Error("stale");
  };
  // A page group has no leaf subtree. Re-read its source siblings and
  // destination members, including the final state after the last write.
  const checkPageGroup = async (key: string, destination: string, page?: Node) => {
    const collection = collections.get(key);
    if (!collection?.mixed) throw new Error("stale");
    const parent = folders.get(collection.parentId)!;
    const path: string[] = [];
    for (let f = folders.get(parent.id); f; f = folders.get(f.parentId)) path.push(f.id);
    const [wrapper, siblings, members] = await Promise.all([
      currentNode(destination),
      chrome.bookmarks.getChildren(parent.id),
      chrome.bookmarks.getChildren(destination),
      ...path.map(checked),
    ]);
    checkWrapper(collection, wrapper, siblings, members, parent.syncing);
    if (page && siblings[page.index ?? 0]?.id !== page.id) throw new Error("stale");
    for (const node of siblings) if (pages.has(node.id)) verifyPage(node);
    for (const member of members) verifyPage(member, destination);
  };
  const checkGroup = async (node: Node, key: string, destination: string) => {
    if (mixed) {
      await checkPageGroup(key, destination, node);
      // Page receipts use a single bookmark fingerprint, never a leaf's.
      return undefined;
    }
    const collection = collections.get(key);
    if (!collection || !node.parentId) throw new Error("stale");
    const parent = folders.get(node.parentId)!;
    const path = new Set<string>();
    for (const id of [parent.id, collection.parentId]) {
      let cursor = folders.get(id);
      while (cursor && !path.has(cursor.id)) {
        path.add(cursor.id);
        cursor = folders.get(cursor.parentId);
      }
    }
    const sourceChildren = chrome.bookmarks.getChildren(parent.id);
    const [wrapper, siblings, members, children, targets] = await Promise.all([
      currentNode(destination),
      sourceChildren,
      chrome.bookmarks.getChildren(destination),
      chrome.bookmarks.getChildren(node.id),
      parent.id === collection.parentId
        ? sourceChildren
        : chrome.bookmarks.getChildren(collection.parentId),
      ...Array.from(path, checked),
    ]);
    checkWrapper(collection, wrapper, targets, members, node.syncing);
    if (members.some((member) => member.title !== folders.get(member.id)?.name))
      throw new Error("stale");

    // Validate the entire leaf and the branch it is about to leave.
    if (
      !sameChildren(children, memberships.get(node.id)) ||
      !sameChildren(siblings, memberships.get(parent.id)) ||
      siblings[node.index ?? 0]?.id !== node.id ||
      !children[0]?.url ||
      (parent.depth > 0 &&
        parent.id !== collection.parentId &&
        !(await retainsPage(parent.id, node.id, siblings)))
    )
      throw new Error("stale");
    for (const child of children) verifyPage(child);
    return children;
  };
  return {
    checked,
    memberships,
    checkGroup,
    native,
    verifyPages: mixed ? checkPageGroup : undefined,
  };
}

async function execute(
  step: CleanupOperation,
  receipt: CleanupReceipt,
  created: Map<string, string>,
  { checked, memberships, checkGroup }: Awaited<ReturnType<typeof prepare>>,
) {
  if (step.type === "create") {
    await checked(step.parentId);
    const children = await chrome.bookmarks.getChildren(step.parentId);
    if (
      !sameChildren(children, memberships.get(step.parentId)) ||
      hasCollection(children, step.title)
    )
      throw new Error("stale");
    const folder = await chrome.bookmarks.create({ parentId: step.parentId, title: step.title });
    memberships.get(step.parentId)?.add(folder.id);
    memberships.set(folder.id, new Set());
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
    const children = target ? await checkGroup(node, step.parentId, destination) : undefined;
    const signature = await identity(node, children);
    await chrome.bookmarks.move(node.id, { parentId: destination });
    memberships.get(destination)?.add(node.id);
    receipt.moved.push({ ...previous, destination, identity: signature });
  } else {
    if (node.url !== undefined || (await chrome.bookmarks.getChildren(node.id)).length)
      throw new Error("stale");
    const expected = memberships.get(node.parentId);
    if (expected) {
      const siblings = await chrome.bookmarks.getChildren(node.parentId);
      if (expected.size < 2 || !expected.has(node.id) || !sameChildren(siblings, expected))
        throw new Error("stale");
    }
    await chrome.bookmarks.remove(node.id);
    receipt.removed.push({
      ...previous,
      title: node.title,
      afterMoves: receipt.moved.length,
      ...(peers ? { peers } : {}),
    });
  }
  memberships.get(node.parentId)?.delete(node.id);
}

export function applyCleanup(
  operations: readonly CleanupOperation[],
  review: CleanupLibrary,
): Promise<CleanupReceipt> {
  const steps = operations.map((step) => ({ ...step }));
  return exclusive(async () => {
    const prepared = await prepare(review, steps);
    const receipt: CleanupReceipt = {
      token: crypto.randomUUID(),
      created: [],
      removed: [],
      moved: [],
    };
    const created = new Map<string, string>();
    try {
      for (const step of steps) await execute(step, receipt, created, prepared);
      if (prepared.verifyPages)
        for (const [key, destination] of created) await prepared.verifyPages(key, destination);
      const completed = prepared.native ? { ...receipt, native: true as const } : receipt;
      await saveReceipt(completed);
      return completed;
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
