import { z } from "zod";

export const DUPLICATE_UNDO_KEY = "bookmarks.deletedDuplicate";

const DeletedDuplicateSchema = z
  .object({
    title: z.string().max(4096),
    url: z.string().min(1).max(2048),
    parentId: z.string().min(1).max(256),
    index: z.number().int().nonnegative(),
  })
  .strict();

export type DeletedDuplicate = z.infer<typeof DeletedDuplicateSchema>;

export async function rememberDeletedDuplicate(record: DeletedDuplicate): Promise<void> {
  await chrome.storage.session.set({ [DUPLICATE_UNDO_KEY]: DeletedDuplicateSchema.parse(record) });
}

export async function readDeletedDuplicate(): Promise<DeletedDuplicate | null> {
  const raw = (await chrome.storage.session.get(DUPLICATE_UNDO_KEY))[DUPLICATE_UNDO_KEY];
  if (raw === undefined) return null;
  return DeletedDuplicateSchema.parse(raw);
}

export async function clearDeletedDuplicate(): Promise<void> {
  await chrome.storage.session.remove(DUPLICATE_UNDO_KEY);
}

export async function undoDeletedDuplicate(): Promise<boolean> {
  const record = await readDeletedDuplicate();
  if (!record) return false;
  await chrome.bookmarks.create({
    parentId: record.parentId,
    index: record.index,
    title: record.title,
    url: record.url,
  });
  await clearDeletedDuplicate();
  return true;
}

export async function snapshotBookmarkForUndo(id: string): Promise<DeletedDuplicate | null> {
  try {
    const [node] = await chrome.bookmarks.get(id);
    if (!node?.url || !node.parentId || node.index === undefined) return null;
    return {
      title: node.title ?? "",
      url: node.url,
      parentId: node.parentId,
      index: node.index,
    };
  } catch {
    return null;
  }
}
