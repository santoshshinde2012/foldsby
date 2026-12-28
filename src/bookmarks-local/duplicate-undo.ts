import { z } from "zod";
import { getBookmarkKnowledgeReview, setBookmarkKnowledge } from "../lib/bookmarks/knowledge";
import { readPageMetadata, savePageMetadata } from "../lib/bookmarks/page-metadata";
import { readBookmarkTags, setBookmarkTags } from "../lib/bookmarks/tags";

export const DUPLICATE_UNDO_KEY = "bookmarks.deletedDuplicate";
export const BULK_UNDO_KEY = "bookmarks.bulkUndo";

const MetadataSchema = z
  .object({
    description: z.string(),
    ogDescription: z.string(),
    keywords: z.string(),
    capturedAt: z.number().int().nonnegative(),
  })
  .strict();

const DeletedDuplicateSchema = z
  .object({
    title: z.string().max(4096),
    url: z.string().min(1),
    parentId: z.string().min(1).max(256),
    index: z.number().int().nonnegative(),
    bookmarkId: z.string().min(1).max(256).optional(),
    note: z.string().max(1200).optional(),
    tags: z.array(z.string()).max(12).optional(),
    metadata: MetadataSchema.optional(),
  })
  .strict();

export type DeletedDuplicate = z.infer<typeof DeletedDuplicateSchema>;

async function clampIndex(parentId: string, index: number): Promise<number> {
  try {
    const children = await chrome.bookmarks.getChildren(parentId);
    if (!Number.isFinite(index) || index < 0) return 0;
    return Math.min(Math.floor(index), children.length);
  } catch {
    return 0;
  }
}

async function attachPrivateData(
  created: chrome.bookmarks.BookmarkTreeNode,
  record: DeletedDuplicate,
) {
  if (!created.id || !created.url) return;
  if (record.note) {
    try {
      await setBookmarkKnowledge(created.id, created.url, record.note);
    } catch {
      /* restore the bookmark even if the note cannot be reattached */
    }
  }
  if (record.tags?.length) {
    try {
      await setBookmarkTags(created.id, created.url, record.tags);
    } catch {
      /* ignore */
    }
  }
  if (record.metadata) {
    try {
      await savePageMetadata(created.id, created.url, record.metadata, record.metadata.capturedAt);
    } catch {
      /* ignore */
    }
  }
}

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

async function restoreRecord(record: DeletedDuplicate): Promise<chrome.bookmarks.BookmarkTreeNode> {
  const index = await clampIndex(record.parentId, record.index);
  const created = await chrome.bookmarks.create({
    parentId: record.parentId,
    index,
    title: record.title,
    url: record.url,
  });
  await attachPrivateData(created, record);
  return created;
}

export async function undoDeletedDuplicate(): Promise<boolean> {
  const record = await readDeletedDuplicate();
  if (!record) return false;
  await restoreRecord(record);
  await clearDeletedDuplicate();
  return true;
}

export async function snapshotBookmarkForUndo(id: string): Promise<DeletedDuplicate | null> {
  try {
    const [node] = await chrome.bookmarks.get(id);
    if (!node?.url || !node.parentId || node.index === undefined) return null;
    let note: string | undefined;
    let tags: string[] | undefined;
    let metadata:
      | { description: string; ogDescription: string; keywords: string; capturedAt: number }
      | undefined;
    try {
      const [notes, tagRows, metaRows] = await Promise.all([
        getBookmarkKnowledgeReview(),
        readBookmarkTags(),
        readPageMetadata(),
      ]);
      note = notes.find((row) => row.bookmarkId === id && row.url === node.url && row.note)?.note;
      const tagRow = tagRows.find((row) => row.bookmarkId === id && row.url === node.url);
      const meta = metaRows.find((row) => row.bookmarkId === id && row.url === node.url);
      if (tagRow?.tags.length) tags = [...tagRow.tags];
      if (meta) {
        metadata = {
          description: meta.description,
          ogDescription: meta.ogDescription,
          keywords: meta.keywords,
          capturedAt: meta.capturedAt,
        };
      }
    } catch {
      /* native snapshot still restores the bookmark */
    }
    return {
      title: node.title ?? "",
      url: node.url,
      parentId: node.parentId,
      index: node.index,
      bookmarkId: node.id,
      ...(note ? { note } : {}),
      ...(tags ? { tags } : {}),
      ...(metadata ? { metadata } : {}),
    };
  } catch {
    return null;
  }
}

export async function rememberBulkUndo(records: readonly DeletedDuplicate[]): Promise<void> {
  await chrome.storage.session.set({
    [BULK_UNDO_KEY]: records.map((record) => DeletedDuplicateSchema.parse(record)),
  });
}

export async function readBulkUndo(): Promise<DeletedDuplicate[] | null> {
  const raw = (await chrome.storage.session.get(BULK_UNDO_KEY))[BULK_UNDO_KEY];
  if (!Array.isArray(raw) || !raw.length) return null;
  return raw.map((row) => DeletedDuplicateSchema.parse(row));
}

export async function clearBulkUndo(): Promise<void> {
  await chrome.storage.session.remove(BULK_UNDO_KEY);
}

export async function undoBulkDelete(): Promise<boolean> {
  const records = await readBulkUndo();
  if (!records) return false;
  for (const record of [...records].reverse()) {
    await restoreRecord(record);
  }
  await clearBulkUndo();
  return true;
}
