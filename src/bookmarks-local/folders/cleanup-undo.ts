import { identity, type CleanupReceipt } from "./cleanup-receipt";

export async function currentNode(id: string) {
  const [node] = await chrome.bookmarks.get(id);
  if (!node || node.unmodifiable || node.folderType === "managed") throw new Error("stale");
  return node;
}

async function verifyMove(step: CleanupReceipt["moved"][number]) {
  const live = await currentNode(step.id);
  const children = step.identity.startsWith("leaf:")
    ? await chrome.bookmarks.getChildren(step.id)
    : undefined;
  if (live.parentId !== step.destination || (await identity(live, children)) !== step.identity)
    throw new Error("stale");
}

async function verifyCreated(
  folder: CleanupReceipt["created"][number],
  allowed: ReadonlySet<string>,
) {
  const live = await currentNode(folder.id);
  if (
    live.parentId !== folder.parentId ||
    live.title !== folder.title ||
    live.url !== undefined ||
    (await chrome.bookmarks.getChildren(folder.id)).some((child) => !allowed.has(child.id))
  )
    throw new Error("stale");
}

type Removed = CleanupReceipt["removed"][number];
type Node = chrome.bookmarks.BookmarkTreeNode;

function checkSiblings(folder: Removed, siblings: Node[]) {
  if (
    siblings.some(
      (s) => s.url === undefined && s.title === folder.title && !folder.peers?.includes(s.id),
    )
  )
    throw new Error("stale");
}

// Refuse a stale receipt before recreating even one folder. A later manual
// filing or rename takes precedence over a pending Undo.
export async function checkUndo(receipt: CleanupReceipt) {
  const children = new Set(receipt.moved.map((m) => m.id));
  const removed = new Set(receipt.removed.map((f) => f.id));
  const siblings = new Map<string, Node[]>();
  for (const folder of receipt.removed) {
    if (removed.has(folder.parentId)) continue;
    const nodes =
      siblings.get(folder.parentId) ?? (await chrome.bookmarks.getChildren(folder.parentId));
    siblings.set(folder.parentId, nodes);
    checkSiblings(folder, nodes);
  }
  for (const move of receipt.moved) {
    if (!removed.has(move.parentId) && !siblings.has(move.parentId)) {
      const parent = await currentNode(move.parentId);
      if (parent.url !== undefined) throw new Error("stale");
    }
    await verifyMove(move);
  }
  for (const folder of receipt.created) await verifyCreated(folder, children);
}

// Consume only completed inverses. When Chrome assigns a replacement ID,
// update all outstanding references so a failed Undo can be retried.
export async function invertCleanup(receipt: CleanupReceipt): Promise<void> {
  // A sibling's recorded index includes exactly the operations that
  // preceded its move. Replay both kinds in reverse chronological order.
  while (receipt.removed.length || receipt.moved.length) {
    const folder = receipt.removed.at(-1);
    if (!folder || receipt.moved.length > (folder.afterMoves ?? receipt.moved.length)) {
      const step = receipt.moved.at(-1)!;
      const siblings = await chrome.bookmarks.getChildren(step.parentId);
      await verifyMove(step);
      await chrome.bookmarks.move(step.id, {
        parentId: step.parentId,
        index: Math.min(step.index, siblings.length),
      });
      receipt.moved.pop();
      continue;
    }
    const siblings = await chrome.bookmarks.getChildren(folder.parentId);
    checkSiblings(folder, siblings);
    const created = await chrome.bookmarks.create({
      parentId: folder.parentId,
      index: Math.min(folder.index, siblings.length),
      title: folder.title,
    });
    receipt.removed.pop();
    for (const pending of receipt.removed) {
      const peer = pending.peers?.indexOf(folder.id) ?? -1;
      if (peer >= 0) pending.peers![peer] = created.id;
    }
    for (const step of [...receipt.removed, ...receipt.moved])
      if (step.parentId === folder.id) step.parentId = created.id;
  }
  while (receipt.created.length) {
    const folder = receipt.created.at(-1)!;
    await verifyCreated(folder, new Set());
    await chrome.bookmarks.remove(folder.id);
    receipt.created.pop();
  }
}
