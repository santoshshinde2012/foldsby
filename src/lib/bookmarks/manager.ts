import { t as translate } from "@/i18n";
import { hostOf, type ManagerBookmark } from "./search";

import { nativeBookmarkMetadata, type NativeBookmarkMetadata } from "./native-tree";

export interface ManagerFolder extends NativeBookmarkMetadata {
  id: string;
  name: string;
  /** A localized display label cannot stand in for a native filing rule. */
  untitled?: true;
  /** Full path including its root, e.g. "Bookmarks Bar / Dev". */
  path: string;
  parentId: string;
  /** Nesting depth (root-level folders are 0) — drives rail indentation. */
  depth: number;
  /** Bookmarks directly in this folder. */
  count: number;
  /** Bookmarks anywhere in this folder's subtree. */
  totalCount: number;
}

export interface ManagerData {
  bookmarks: ManagerBookmark[];
  folders: ManagerFolder[];
}

export async function getManagerData(): Promise<ManagerData> {
  return projectTree(await chrome.bookmarks.getTree());
}

/** Flatten a single tree snapshot without reading live state during traversal. */
export function projectTree(tree: readonly chrome.bookmarks.BookmarkTreeNode[]): ManagerData {
  const bookmarks: ManagerBookmark[] = [];
  const folders: ManagerFolder[] = [];
  const folderById = new Map<string, ManagerFolder>();

  const visit = (
    node: chrome.bookmarks.BookmarkTreeNode,
    parentParts: readonly string[],
    parentName: string,
    depth: number,
    inheritedProtection?: NativeBookmarkMetadata["unmodifiable"],
  ): void => {
    const metadata = nativeBookmarkMetadata(node, inheritedProtection);
    const isFolder = node.url === undefined;
    if (node.id === "0") {
      // Synthetic super-root: descend into the real roots at depth 0.
      node.children?.forEach((c) => visit(c, [], "", 0));
      return;
    }
    if (isFolder) {
      const name = node.title || translate("common_untitled_folder");
      const parts = [...parentParts, name];
      const folder: ManagerFolder = {
        id: node.id,
        name,
        ...(!node.title.trim() ? { untitled: true as const } : {}),
        path: parts.join(" / "),
        parentId: node.parentId ?? "0",
        depth,
        count: 0,
        totalCount: 0,
        ...metadata,
      };
      folders.push(folder);
      folderById.set(folder.id, folder);
      node.children?.forEach((c) => visit(c, parts, name, depth + 1, metadata.unmodifiable));
      return;
    }
    if (typeof node.url === "string" && node.url) {
      bookmarks.push({
        ...(metadata.unmodifiable ? { unmodifiable: metadata.unmodifiable } : {}),
        id: node.id,
        title: node.title ?? "",
        url: node.url,
        host: hostOf(node.url),
        parentId: node.parentId ?? "",
        folderName: parentName,
        folderPath: parentParts.join(" / ") || parentName,
        folderNames: parentParts,

        dateAdded: node.dateAdded ?? 0,
      });
    }
  };
  tree.forEach((root) => visit(root, [], "", 0));

  // Tally direct + subtree counts by walking each bookmark up its parent chain.
  for (const bm of bookmarks) {
    let folder = folderById.get(bm.parentId);
    if (folder) folder.count += 1;
    const seen = new Set<string>();
    while (folder && !seen.has(folder.id)) {
      seen.add(folder.id);
      folder.totalCount += 1;
      folder = folderById.get(folder.parentId);
    }
  }

  return { bookmarks, folders };
}

/** Rename a bookmark (its title). Returns false on failure (e.g. it was deleted). */
export async function renameBookmark(id: string, title: string): Promise<boolean> {
  try {
    await chrome.bookmarks.update(id, { title });
    return true;
  } catch {
    return false;
  }
}

/** The bookmark the person reviewed, before a potentially long-running check. */
export interface ReviewedBookmark {
  url: string;
  title: string;
  parentId: string;
}

/**
 * A native ID survives edits. Re-read the reviewed fields just before a write,
 * so a repaired URL or a later manual filing is never treated as the old page.
 * Chrome has no compare-and-swap mutation; this narrows, rather than eliminates,
 * the race with other extensions or sync.
 */
export async function isReviewedBookmark(id: string, expected: ReviewedBookmark): Promise<boolean> {
  try {
    const [node] = await chrome.bookmarks.get(id);
    return (
      !!node &&
      !node.unmodifiable &&
      node.url === expected.url &&
      node.title === expected.title &&
      node.parentId === expected.parentId
    );
  } catch {
    return false;
  }
}

/** Permanently delete a bookmark, optionally refusing a stale preview. */
export async function removeBookmark(id: string, expected?: ReviewedBookmark): Promise<boolean> {
  try {
    if (expected && !(await isReviewedBookmark(id, expected))) return false;
    await chrome.bookmarks.remove(id);
    return true;
  } catch {
    return false;
  }
}

export const TREE_CHANGE_COALESCE_MS = 250;

export function onBookmarkTreeChanged(cb: () => void): () => void {
  const b = chrome.bookmarks;
  const fns = [
    b.onCreated,
    b.onRemoved,
    b.onChanged,
    b.onMoved,
    b.onChildrenReordered,
    b.onImportEnded,
  ];

  let timer: ReturnType<typeof setTimeout> | null = null;
  let coalesced = false;

  const arm = (): void => {
    timer = setTimeout(() => {
      timer = null;
      // Nothing arrived during the window: the storm is over, so stop re-arming
      // rather than ticking forever behind an idle page.
      if (!coalesced) return;
      coalesced = false;
      cb();
      arm();
    }, TREE_CHANGE_COALESCE_MS);
  };

  const onTreeEvent = (): void => {
    if (timer !== null) {
      coalesced = true;
      return;
    }
    cb();
    arm();
  };

  for (const ev of fns) ev?.addListener(onTreeEvent);
  return () => {
    for (const ev of fns) ev?.removeListener(onTreeEvent);
    // A pending trailing call must not outlive the subscription: the subscriber
    // is a React effect, and the component that owns it may already be gone.
    if (timer !== null) clearTimeout(timer);
    timer = null;
    coalesced = false;
  };
}
