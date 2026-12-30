import { z } from "zod";

const key = "bookmarks.cleanupReceipt";
const id = z.string().min(1);
const position = z.object({ id, parentId: id, index: z.number().int().nonnegative() });
const receiptSchema = z
  .object({
    token: id,
    native: z.literal(true).optional(),
    created: z.array(z.object({ id, parentId: id, title: z.string() }).strict()),
    moved: z.array(position.extend({ destination: id, identity: id }).strict()),
    removed: z.array(
      position
        .extend({
          title: z.string(),
          peers: z.array(id).optional(),
          // The number of moves already completed when this folder was removed.
          // Receipts from older builds undo removals first, as before.
          afterMoves: z.number().int().nonnegative().optional(),
        })
        .strict(),
    ),
  })
  .strict();

export type CleanupReceipt = z.infer<typeof receiptSchema>;

export async function readCleanupReceipt(): Promise<CleanupReceipt | null> {
  const raw: unknown = (await chrome.storage.session.get(key))[key];
  if (raw === undefined) return null;
  return receiptSchema.parse(raw);
}

export async function saveReceipt(receipt: CleanupReceipt | null): Promise<void> {
  if (!receipt) return chrome.storage.session.remove(key);
  await chrome.storage.session.set({ [key]: receiptSchema.parse(receipt) });
}

// Session storage needs to recognize later edits without retaining page
// titles, URLs or notes. Parent is checked separately, since a move changes it.
type Node = chrome.bookmarks.BookmarkTreeNode;
function fields(node: Node) {
  return [node.id, node.title, node.url, node.dateAdded, node.syncing];
}

// Group members are leaf folders. Include every reviewed page in their
// fingerprint so Undo cannot carry a newly filed bookmark across branches.
// Reordering alone is harmless because moving a folder preserves child order.
export async function identity(node: Node, children?: readonly Node[]): Promise<string> {
  const value = children
    ? [
        fields(node),
        [...children]
          .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
          .map((child) => [...fields(child), child.unmodifiable]),
      ]
    : fields(node);
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return (children ? "leaf:" : "") + btoa(String.fromCharCode(...new Uint8Array(digest)));
}
