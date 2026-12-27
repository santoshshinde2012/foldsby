import type { ManagerFolder } from "../../lib/bookmarks/manager";
import { BOOKMARK_LIMITS } from "../../shared/bookmark-settings";

export interface FolderEdit {
  id: string;
  name: string;
  parentId: string;
}

type Issue = "invalid" | "cycle" | "conflict" | "protected";
interface Preview {
  changes: { id: string; before: string; after: string }[];
  error?: Issue;
}

export function editable(folder: ManagerFolder): boolean {
  return (
    folder.id !== "0" &&
    folder.parentId !== "0" &&
    folder.depth > 0 &&
    !folder.folderType &&
    !folder.unmodifiable
  );
}

export function siblingKey({ name, parentId }: FolderEdit): string {
  // Folder names are literal labels. Sorting words or dropping punctuation
  // as in search would make distinct names such as C and C++ collide.
  return JSON.stringify([
    parentId,
    name.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase(),
  ]);
}

type Review = Preview & { edits: FolderEdit[] };
const reject = (error: Issue): Review => ({ changes: [], edits: [], error });

export function reviewFolders(
  folders: readonly ManagerFolder[],
  edits: readonly FolderEdit[],
): Review {
  const original = new Map(folders.map((folder) => [folder.id, folder]));
  if (original.size !== folders.length || original.has("0")) return reject("invalid");
  const final = new Map<string, FolderEdit>(original);
  const changed = new Set<string>();
  const seen = new Set<string>();

  for (const edit of edits) {
    const old = original.get(edit.id);
    if (!old || seen.has(edit.id)) return reject("invalid");
    seen.add(edit.id);
    if (!editable(old) || edit.parentId === "0") return reject("protected");
    const parent = original.get(edit.parentId);
    if (!parent) return reject("invalid");
    if (parent.unmodifiable || parent.folderType === "managed" || parent.syncing !== old.syncing)
      return reject("protected");

    // Native labels can exceed the limit or be blank. Reparenting alone
    // must never truncate them or write a translated placeholder.
    const unchanged = edit.name === old.name || (old.untitled && edit.name === "");
    const name = unchanged ? old.name : edit.name.trim();
    if (
      name !== old.name &&
      (!name ||
        name.length > BOOKMARK_LIMITS.MAX_FOLDER_NAME_CHARS ||
        /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name))
    )
      return reject("invalid");
    if (name === old.name && parent.id === old.parentId) continue;

    // A current descendant cannot be a destination, even when another
    // edit would take it out of this subtree before the move.
    let ancestor: ManagerFolder | undefined = parent;
    const chain = new Set<string>([old.id]);
    while (ancestor) {
      if (chain.has(ancestor.id)) return reject("cycle");
      chain.add(ancestor.id);
      ancestor = original.get(ancestor.parentId);
    }
    changed.add(old.id);
    final.set(old.id, { id: old.id, name, parentId: parent.id });
  }

  // Check the final sibling sets together so swaps are valid. An unrelated
  // pre-existing duplicate is no reason to block the whole library.
  const occupied = new Set<string>();
  const added = new Set<string>();
  for (const old of folders) {
    const key = siblingKey(final.get(old.id)!);
    const incoming = changed.has(old.id) && key !== siblingKey(old);
    if (added.has(key) || (incoming && occupied.has(key))) return reject("conflict");
    occupied.add(key);
    if (incoming) added.add(key);
  }

  // Resolve by ID, including below moved ancestors. A literal slash in a
  // name is allowed, so a display path cannot be used to test ancestry.
  const paths = new Map<string, { path: string; depth: number }>();
  const changes: Preview["changes"] = [];
  const ordered: FolderEdit[] = [];
  for (const folder of folders) {
    let id = folder.id;
    const chain: FolderEdit[] = [];
    const visiting = new Set<string>();
    while (id !== "0" && !paths.has(id)) {
      if (visiting.has(id)) return reject("cycle");
      const item = final.get(id);
      if (!item) return reject("invalid");
      visiting.add(id);
      chain.push(item);
      id = item.parentId;
    }
    while (chain.length) {
      const item = chain.pop()!;
      const parent = paths.get(item.parentId);
      paths.set(item.id, {
        path: parent ? parent.path + " / " + item.name : item.name,
        depth: parent ? parent.depth + 1 : 0,
      });
    }
    const after = paths.get(folder.id)!.path;
    if (changed.has(folder.id)) ordered.push(final.get(folder.id)!);
    if (changed.has(folder.id) || after !== folder.path)
      changes.push({ id: folder.id, before: folder.path, after });
  }
  // Parents first prevents a temporary cycle during a multi-level move.
  ordered.sort((a, b) => paths.get(a.id)!.depth - paths.get(b.id)!.depth);
  return { changes, edits: ordered };
}

export function planFolders(
  folders: readonly ManagerFolder[],
  edits: readonly FolderEdit[],
): Preview {
  const { changes, error } = reviewFolders(folders, edits);
  return error ? { changes, error } : { changes };
}
