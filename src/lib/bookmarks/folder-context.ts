import { z } from "zod";
import { BOOKMARK_DATA_KEYS, COLLECTION_LOCKS } from "./data-keys";
import { MAX_CONTEXT_CHARS } from "./folder-limits";
import { getManagerData, type ManagerFolder } from "./manager";
import { readCollection, writeCollection } from "./private-collections";

const LOCK = COLLECTION_LOCKS.contexts;
const key = BOOKMARK_DATA_KEYS.contexts;
const id = z.string().min(1).max(256);
const text = z.string().trim().max(MAX_CONTEXT_CHARS);
const rows = z.array(z.object({ folderId: id, context: text.min(1) }).strict());

async function readAll(): Promise<Map<string, string>> {
  const saved = await readCollection(key, (value) => {
    const parsed = rows.parse(value);
    if (new Set(parsed.map((row) => row.folderId)).size !== parsed.length) {
      throw new Error("Duplicate folder context");
    }
    return parsed;
  });
  return new Map(saved.map((row) => [row.folderId, row.context]));
}

/** Only the direct value belongs in the editor. A delayed tree snapshot may
 * lack a newly created folder, so reads never prune the stored collection. */
export function readContexts(
  folders: readonly ManagerFolder[],
): Promise<ReadonlyMap<string, string>> {
  return navigator.locks.request(LOCK, async () => {
    const saved = await readAll();
    const live = new Map<string, string>();
    for (const folder of folders) {
      const context = saved.get(folder.id);
      if (context) live.set(folder.id, context);
    }
    return live;
  });
}

// projectTree emits parents before children. Build each path once per tree
// snapshot, independent of display names and how many bookmarks share it.
export function inheritedContexts(
  folders: readonly ManagerFolder[],
  direct: ReadonlyMap<string, string>,
): ReadonlyMap<string, string> {
  const inherited = new Map<string, string>();
  if (!direct.size) return inherited;
  for (const { id, parentId } of folders) {
    const parent = inherited.get(parentId);
    const own = direct.get(id);
    const value = parent && own ? parent + "\n" + own : parent || own;
    if (value) inherited.set(id, value);
  }
  return inherited;
}

/** One save may change multiple folders. Compare just those original values
 * under the cross-tab lock so disjoint edits merge and conflicts fail together. */
export async function saveContexts(
  expected: ReadonlyMap<string, string>,
  edits: ReadonlyMap<string, string>,
  guard?: (write: () => Promise<void>) => Promise<void>,
): Promise<void> {
  if (!edits.size) return;
  const changes = Array.from(edits, ([folderId, value]) => ({
    folderId: id.parse(folderId),
    previous: expected.get(folderId) ?? "",
    next: text.parse(value),
  }));
  await navigator.locks.request(LOCK, async () => {
    const stored = await readAll();
    const { folders } = await getManagerData();
    const live = new Set(folders.map((folder) => folder.id));
    for (const { folderId, previous, next } of changes) {
      if (!live.has(folderId)) throw new Error("Bookmark folder missing");
      if ((stored.get(folderId) ?? "") !== previous) throw new Error("Folder context changed");
      if (next) stored.set(folderId, next);
      else stored.delete(folderId);
    }
    const records = Array.from(stored, ([folderId, context]) => ({ folderId, context }));
    const write = () =>
      writeCollection(
        key,
        records.filter((row) => live.has(row.folderId)),
      );
    return guard ? guard(write) : write();
  });
}
