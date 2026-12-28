import { z } from "zod";
import { getBookmarkKnowledgeReview, setBookmarkKnowledge } from "../lib/bookmarks/knowledge";
import { getManagerData } from "../lib/bookmarks/manager";
import { withBookmarkOperation } from "../lib/bookmarks/operation-lock";
import { readPageMetadata, savePageMetadata } from "../lib/bookmarks/page-metadata";
import type { ManagerBookmark } from "../lib/bookmarks/search";
import { readBookmarkTags, setBookmarkTags } from "../lib/bookmarks/tags";

export const DUPLICATE_UNDO_KEY = "bookmarks.deletedDuplicate";
export const BULK_UNDO_KEY = "bookmarks.bulkUndo";
type UndoKey = typeof DUPLICATE_UNDO_KEY | typeof BULK_UNDO_KEY;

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
    syncing: z.boolean().optional(),
    note: z.string().max(1200).optional(),
    tags: z.array(z.string()).max(12).optional(),
    metadata: MetadataSchema.optional(),
  })
  .strict();

export type DeletedDuplicate = z.infer<typeof DeletedDuplicateSchema>;

// Load the private collections once for a batch. A failed read must stop a
// deletion before losing access to the notes attached to the original IDs.
export async function snapshotter(bookmarks?: readonly ManagerBookmark[]) {
  const [notes, tags, metadata] = await Promise.all([
    getBookmarkKnowledgeReview(bookmarks),
    readBookmarkTags(),
    readPageMetadata(),
  ]);
  const byId = <T extends { bookmarkId: string }>(rows: readonly T[]) =>
    new Map(rows.map((row) => [row.bookmarkId, row]));
  const noteById = byId(notes);
  const tagsById = byId(tags);
  const metaById = byId(metadata);
  return (node: chrome.bookmarks.BookmarkTreeNode): DeletedDuplicate => {
    const { id, title, url, parentId, index, syncing } = node;
    if (!url || !parentId || index === undefined || node.unmodifiable)
      throw new Error("Invalid bookmark");
    const note = noteById.get(id);
    const tag = tagsById.get(id);
    const meta = metaById.get(id);
    return {
      title,
      url,
      parentId,
      index,
      bookmarkId: id,
      ...(syncing !== undefined ? { syncing } : {}),
      ...(note?.url === url && note.status === "live" ? { note: note.note } : {}),
      ...(tag?.url === url ? { tags: tag.tags } : {}),
      ...(meta?.url === url
        ? {
            metadata: {
              description: meta.description,
              ogDescription: meta.ogDescription,
              keywords: meta.keywords,
              capturedAt: meta.capturedAt,
            },
          }
        : {}),
    };
  };
}

async function attachPrivateData(id: string, row: DeletedDuplicate) {
  if (row.note !== undefined) await setBookmarkKnowledge(id, row.url, row.note);
  if (row.tags?.length) await setBookmarkTags(id, row.url, row.tags);
  if (row.metadata) await savePageMetadata(id, row.url, row.metadata, row.metadata.capturedAt);
}

// Keep the existing session formats readable. A short separate cursor lets a
// large Undo checkpoint progress without rewriting all the private data.
const cursor = z
  .object({
    next: z.number().int().nonnegative(),
    before: z.array(z.string()).optional(),
    created: z.string().optional(),
  })
  .strict();
const progress = (key: UndoKey) => key + ".progress";
const read = async (key: string): Promise<unknown> => (await chrome.storage.session.get(key))[key];

export async function readDeletedDuplicate(): Promise<DeletedDuplicate | null> {
  const raw = await read(DUPLICATE_UNDO_KEY);
  return raw === undefined ? null : DeletedDuplicateSchema.parse(raw);
}

export async function readBulkUndo(): Promise<DeletedDuplicate[] | null> {
  const raw = await read(BULK_UNDO_KEY);
  return raw === undefined ? null : DeletedDuplicateSchema.array().parse(raw);
}

export async function pendingDeletionParents(): Promise<ReadonlySet<string>> {
  const [one, many] = await Promise.all([readDeletedDuplicate(), readBulkUndo()]);
  const parents = new Set(many?.map((row) => row.parentId));
  if (one) parents.add(one.parentId);
  return parents;
}

async function clear(key: UndoKey) {
  await chrome.storage.session.remove(key);
  await chrome.storage.session.remove(progress(key));
}

// Caller holds the bookmark operation lock. Reserve the entire session record
// before the first native write. If Chrome refuses a later removal, keep just
// the committed prefix. Undo also skips live original IDs after interruptions.
export async function journalDeletion(
  key: UndoKey,
  records: readonly DeletedDuplicate[],
  remove: (index: number) => Promise<void>,
) {
  if (!records.length) return;
  const previous = await read(key);
  const oldProgress = await read(progress(key));
  const rows = DeletedDuplicateSchema.array().parse(records);
  await chrome.storage.session.set({
    [key]: key === BULK_UNDO_KEY ? rows : rows[0],
    [progress(key)]: { next: 0 },
  });
  let done = 0;
  try {
    for (; done < rows.length; done++) await remove(done);
  } catch (error) {
    if (done) await chrome.storage.session.set({ [key]: rows.slice(0, done) });
    else if (previous !== undefined)
      await chrome.storage.session.set({
        [key]: previous,
        [progress(key)]: oldProgress ?? { next: 0 },
      });
    else await clear(key);
    throw error;
  }
}

const identity = (row: Pick<DeletedDuplicate, "parentId" | "title" | "url">) =>
  JSON.stringify([row.parentId, row.title, row.url]);

function restore(key: UndoKey): Promise<boolean> {
  return withBookmarkOperation(async () => {
    const records =
      key === BULK_UNDO_KEY
        ? await readBulkUndo()
        : [await readDeletedDuplicate()].filter((r) => r !== null);
    if (!records?.length) return false;
    // The positions were captured before *any* removals. Fill lower gaps first.
    records.sort((a, b) => a.index - b.index);
    const state = cursor.parse((await read(progress(key))) ?? { next: 0 });
    const data = await getManagerData();
    const byId = new Map(data.folders.map((folder) => [folder.id, folder]));
    const live = new Map(data.bookmarks.map((item) => [item.id, item]));
    const peers = new Map<string, string[]>();
    for (const item of data.bookmarks) {
      const k = identity(item);
      const ids = peers.get(k) ?? [];
      ids.push(item.id);
      peers.set(k, ids);
    }
    const pending = records.slice(state.next);
    for (const row of pending) {
      if (row.bookmarkId && live.has(row.bookmarkId)) continue;
      const parent = byId.get(row.parentId);
      if (
        !parent ||
        parent.unmodifiable ||
        (row.syncing !== undefined && parent.syncing !== row.syncing)
      )
        throw new Error("Original bookmark folder is unavailable");
    }
    const save = (value: z.infer<typeof cursor>) =>
      chrome.storage.session.set({ [progress(key)]: value });
    for (const [offset, row] of pending.entries()) {
      const next = state.next + offset;
      if (row.bookmarkId && live.has(row.bookmarkId)) continue;
      const k = identity(row);
      const same = peers.get(k) ?? [];
      let id = offset === 0 ? state.created : undefined;
      if (id && !same.includes(id)) throw new Error("Restored bookmark changed");
      if (!id && offset === 0 && state.before) {
        // Creation can finish just before a tab closes or a checkpoint fails.
        const before = new Set(state.before);
        const additions = same.filter((other) => !before.has(other));
        if (additions.length > 1) throw new Error("Ambiguous bookmark recovery");
        id = additions[0];
      }
      if (!id) {
        const children = await chrome.bookmarks.getChildren(row.parentId);
        await save({ next, before: same });
        const created = await chrome.bookmarks.create({
          parentId: row.parentId,
          index: Math.min(row.index, children.length),
          title: row.title,
          url: row.url,
        });
        id = created.id;
        same.push(id);
        peers.set(k, same);
      }
      if (row.note !== undefined || row.tags?.length || row.metadata) {
        await save({ next, created: id });
        await attachPrivateData(id, row);
      }
      await save({ next: next + 1 });
    }
    await clear(key);
    return true;
  });
}

export const undoDeletedDuplicate = () => restore(DUPLICATE_UNDO_KEY);
export const undoBulkDelete = () => restore(BULK_UNDO_KEY);
