import { projectTree, type ManagerData, type ManagerFolder } from "../../lib/bookmarks/manager";
import type { ManagerBookmark } from "../../lib/bookmarks/search";
import { hasConsent } from "../consent";
import { withBookmarkOperation } from "../../lib/bookmarks/operation-lock";
import { peekTidyUndo } from "../../lib/bookmarks/pending-undo";
import { reviewFolders, type FolderEdit } from "./refactor-plan";

export { editable, planFolders, type FolderEdit } from "./refactor-plan";

type Failure =
  | NonNullable<ReturnType<typeof reviewFolders>["error"]>
  | "stale"
  | "pending"
  | "failed"
  | "rollback-incomplete";

export class FolderRefactorError extends Error {
  constructor(
    readonly code: Failure,
    cause?: unknown,
  ) {
    super(code, { cause });
    this.name = "FolderRefactorError";
  }
}

type Node = chrome.bookmarks.BookmarkTreeNode;
type Folder = Omit<Node, "children"> & { children: string[] };
type Snapshot = Map<string, Folder>;
type Step = { id: string; title: string } | { id: string; parentId: string; index?: number };

export interface FolderReceipt {
  readonly snapshot: Snapshot;
  readonly steps: Step[];
}

// Keep raw folder titles (including empty strings) and the order of *all*
// children. The receipt needs no bookmark URLs, notes or bookmark titles.
function snapshot(nodes: readonly Node[]): Snapshot {
  const result: Snapshot = new Map();
  const visit = ({ children = [], ...node }: Node) => {
    if (node.url !== undefined) return;
    result.set(node.id, { ...node, children: children.map((child) => child.id) });
    for (const child of children) visit(child);
  };
  for (const node of nodes) visit(node);
  return result;
}

function matches(folder: Folder, node: Node): boolean {
  return (
    node.url === undefined &&
    node.title === folder.title &&
    node.parentId === folder.parentId &&
    node.syncing === folder.syncing &&
    node.folderType === folder.folderType &&
    node.unmodifiable === folder.unmodifiable &&
    node.dateAdded === folder.dateAdded
  );
}

// Chrome has no compare-and-swap. Recheck only the affected paths and
// sibling sets before each native write, including inverse writes.
async function verify(
  tree: Snapshot,
  steps: readonly Step[],
  checkSubtrees = false,
): Promise<void> {
  const paths = new Set<string>();
  const inspect = (id: string) => {
    while (id !== "0" && !paths.has(id)) {
      paths.add(id);
      id = tree.get(id)!.parentId!;
    }
  };
  const lists = new Set<string>();
  for (const step of steps) {
    inspect(step.id);
    lists.add(tree.get(step.id)!.parentId!);
    if ("parentId" in step) {
      inspect(step.parentId);
      lists.add(step.parentId);
    }
  }
  // The preview also showed inherited path changes. At completion and before
  // Undo, compare each affected child list. Looking up only the known folder
  // IDs misses new descendants and bookmarks filed after the review.
  if (checkSubtrees) {
    const branches = new Set(steps.map((step) => step.id));
    for (const id of branches) {
      lists.add(id);
      for (const child of tree.get(id)!.children) if (tree.has(child)) branches.add(child);
    }
  }
  const [first, ...others] = paths;
  if (!first) throw new FolderRefactorError("stale");
  const [nodes, children] = await Promise.all([
    chrome.bookmarks.get([first, ...others]),
    Promise.all(
      [...lists].map(async (parentId) => ({
        expected: tree.get(parentId)!.children,
        actual: await chrome.bookmarks.getChildren(parentId),
      })),
    ),
  ]);
  if (
    nodes.length !== paths.size ||
    nodes.some((node) => !paths.has(node.id) || !matches(tree.get(node.id)!, node))
  )
    throw new FolderRefactorError("stale");
  for (const { expected, actual } of children) {
    if (
      expected.length !== actual.length ||
      actual.some((node, index) => {
        const folder = tree.get(node.id);
        return (
          node.id !== expected[index] || (folder ? !matches(folder, node) : node.url === undefined)
        );
      })
    )
      throw new FolderRefactorError("stale");
  }
}

// Every successful write supplies one inverse. A move's index is captured
// at that precise step, so reversing two moves from one parent works even
// when native bookmarks and folders were interleaved.
async function write(tree: Snapshot, step: Step): Promise<Step> {
  await verify(tree, [step]);
  const current = tree.get(step.id)!;
  if ("title" in step) {
    const title = current.title;
    await chrome.bookmarks.update(step.id, { title: step.title });
    current.title = step.title;
    return { id: step.id, title };
  }
  const parentId = current.parentId!;
  const origin = tree.get(parentId)!.children;
  const target = tree.get(step.parentId)!.children;
  const index = origin.indexOf(step.id);
  const position = step.index ?? target.length;
  if (index < 0 || position > target.length) throw new FolderRefactorError("stale");
  await chrome.bookmarks.move(step.id, { parentId: step.parentId, index: position });
  origin.splice(index, 1);
  target.splice(position, 0, step.id);
  current.parentId = step.parentId;
  return { id: step.id, parentId, index };
}

async function run(snapshot: Snapshot, steps: readonly Step[]): Promise<FolderReceipt> {
  const inverse: Step[] = [];
  try {
    for (const step of steps) inverse.push(await write(snapshot, step));
    await verify(snapshot, inverse, true);
    return { snapshot, steps: inverse.reverse() };
  } catch (cause) {
    // A changed path can make one inverse unsafe. Still attempt the other
    // independent inverses, and never report a partial rollback as success.
    let incomplete = false;
    for (const step of inverse.reverse()) {
      try {
        await write(snapshot, step);
      } catch {
        incomplete = true;
      }
    }
    if (incomplete) throw new FolderRefactorError("rollback-incomplete", cause);
    if (cause instanceof FolderRefactorError) throw cause;
    throw new FolderRefactorError("failed", cause);
  }
}

function sameReview(old: ManagerFolder, current: ManagerFolder): boolean {
  return (
    current.id === old.id &&
    current.parentId === old.parentId &&
    current.name === old.name &&
    current.path === old.path &&
    current.untitled === old.untitled &&
    current.depth === old.depth &&
    current.syncing === old.syncing &&
    current.folderType === old.folderType &&
    current.unmodifiable === old.unmodifiable &&
    current.count === old.count &&
    current.totalCount === old.totalCount
  );
}

// Suggestions can depend on any folder, including a sibling outside the
// proposed changes. Native order and local annotations are not evidence.
export function checkReviewedTree(
  live: ManagerData,
  reviewed: ReadonlyMap<string, ManagerFolder>,
  evidence?: readonly ManagerBookmark[],
): void {
  if (
    live.folders.length !== reviewed.size ||
    live.folders.some((folder) => {
      const old = reviewed.get(folder.id);
      return !old || !sameReview(old, folder);
    })
  )
    throw new FolderRefactorError("stale");
  if (!evidence) return;
  if (live.bookmarks.length !== evidence.length) throw new FolderRefactorError("stale");
  const current = new Map(live.bookmarks.map((bookmark) => [bookmark.id, bookmark]));
  for (const old of evidence) {
    const now = current.get(old.id);
    if (
      !now ||
      now.unmodifiable !== old.unmodifiable ||
      now.title !== old.title ||
      now.url !== old.url ||
      now.parentId !== old.parentId ||
      now.dateAdded !== old.dateAdded
    )
      throw new FolderRefactorError("stale");
    current.delete(old.id);
  }
}

export async function applyFolders(
  folders: readonly ManagerFolder[],
  edits: readonly FolderEdit[],
  evidence?: readonly ManagerBookmark[],
  guard?: (write: () => Promise<FolderReceipt>) => Promise<FolderReceipt>,
): Promise<FolderReceipt> {
  const plan = reviewFolders(folders, edits);
  if (plan.error || !plan.edits.length) throw new FolderRefactorError(plan.error ?? "invalid");
  const reviewed = new Map(folders.map((folder) => [folder.id, { ...folder }]));
  const pages = evidence?.map((page) => ({ ...page }));
  return withBookmarkOperation(async () => {
    if (pages && !(await hasConsent())) throw new FolderRefactorError("stale");
    if (await peekTidyUndo()) throw new FolderRefactorError("pending");
    const tree = await chrome.bookmarks.getTree();
    checkReviewedTree(projectTree(tree), reviewed, pages);
    if (pages && !(await hasConsent())) throw new FolderRefactorError("stale");
    const steps: Step[] = [];
    for (const { id, name, parentId } of plan.edits) {
      const before = reviewed.get(id)!;
      if (before.name !== name) steps.push({ id, title: name });
      if (before.parentId !== parentId) steps.push({ id, parentId });
    }
    const write = () => run(snapshot(tree), steps);
    return guard ? guard(write) : write();
  });
}

export async function undoFolders(receipt: FolderReceipt): Promise<void> {
  return withBookmarkOperation(async () => {
    if (await peekTidyUndo()) throw new FolderRefactorError("pending");
    if (!receipt.steps.length) throw new FolderRefactorError("stale");
    await verify(receipt.snapshot, receipt.steps, true);
    // Failed rollback must never silently change what this receipt authorizes.
    await run(structuredClone(receipt.snapshot), receipt.steps);
    receipt.steps.length = 0;
  });
}
