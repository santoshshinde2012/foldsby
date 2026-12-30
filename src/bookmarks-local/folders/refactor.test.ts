import { afterEach, expect, it, vi } from "vitest";
import { projectTree } from "../../lib/bookmarks/manager";
import { withBookmarkOperation } from "../../lib/bookmarks/operation-lock";
import { applyFolders, editable, planFolders, undoFolders, type FolderEdit } from "./refactor";

type Node = chrome.bookmarks.BookmarkTreeNode;
const folder = (id: string, title: string, children: Node[] = []): Node => ({
  id,
  title,
  children,
  syncing: false,
});
const link = (id: string): Node => ({
  id,
  title: id,
  url: "https://example.test/" + id,
  syncing: false,
});
const edit = (id: string, name: string, parentId = "1"): FolderEdit => ({ id, name, parentId });

function setup() {
  const child = folder("child", "Child", [link("page")]);
  const a = folder("a", "Work", [child]);
  const b = folder("b", "Play");
  const row = folder("1", "Bar", [link("first"), a, link("middle"), b, link("last")]);
  const c = folder("c", "Inbox", [link("saved")]);
  const d = folder("d", "", []);
  const managed = folder("managed", "Managed", [folder("policy", "Policy")]);
  managed.folderType = "managed";
  const other = folder("2", "Other", [c, d]);
  const sync = folder("sync", "Synced");
  sync.syncing = true;
  const tree = [folder("0", "", [row, other, managed, sync])];
  const nodes = new Map<string, Node>();
  const setPositions = (node: Node) => {
    nodes.set(node.id, node);
    node.children?.forEach((next, index) => {
      next.parentId = node.id;
      next.index = index;
      setPositions(next);
    });
  };
  setPositions(tree[0]!);
  const node = (id: string) => nodes.get(id)!;
  const shallow = ({ children: _, ...fields }: Node) => fields;
  const getTree = vi.fn(async () => structuredClone(tree));
  const get = vi.fn(async (ids: string | string[]) => [ids].flat().map((id) => shallow(node(id))));
  const getChildren = vi.fn(async (id: string) => node(id).children!.map(shallow));
  const update = vi.fn(async (id: string, { title }: { title: string }) => {
    node(id).title = title;
    return shallow(node(id));
  });
  const move = vi.fn(
    async (id: string, { parentId, index }: { parentId: string; index?: number }) => {
      const item = node(id);
      const original = node(item.parentId!);
      original.children!.splice(item.index!, 1);
      const destination = node(parentId);
      destination.children!.splice(index ?? destination.children!.length, 0, item);
      setPositions(tree[0]!);
      return shallow(item);
    },
  );
  const session = { get: vi.fn(async (): Promise<Record<string, unknown>> => ({})) };
  vi.stubGlobal("chrome", {
    bookmarks: { getTree, get, getChildren, update, move },
    storage: { session },
  });
  const { folders } = projectTree(tree);
  return { folders, tree, session, move, update, a, b, c, d, child, other, row };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("previews the final subtree paths, independent of edit order, without writing", () => {
  const { folders, update, move } = setup();
  const batch = [edit("c", "Archive", "2"), edit("a", "  Projects  ", "c")];
  expect(planFolders(folders, batch)).toEqual({
    changes: [
      { id: "a", before: "Bar / Work", after: "Other / Archive / Projects" },
      { id: "child", before: "Bar / Work / Child", after: "Other / Archive / Projects / Child" },
      { id: "c", before: "Other / Inbox", after: "Other / Archive" },
    ],
  });
  expect(planFolders(folders, [edit("b", "Play")])).toEqual({ changes: [] });
  expect(update).not.toHaveBeenCalled();
  expect(move).not.toHaveBeenCalled();
});

it.each([
  ["invalid", [edit("b", " ")]],
  ["invalid", [edit("b", "a".repeat(61))]],
  ["invalid", [edit("a", "Digital\nArt")]],
  ["invalid", [edit("a", "New"), edit("a", "Other")]],
  ["invalid", [edit("gone", "Other")]],
  ["invalid", [edit("a", "New", "gone")]],
  ["protected", [edit("1", "Home", "0")]],
  ["protected", [edit("a", "New", "0")]],
  ["protected", [edit("policy", "New", "managed")]],
  ["protected", [edit("b", "New", "managed")]],
  ["protected", [edit("a", "Work", "sync")]],
  ["conflict", [edit("a", " Ｐｌａｙ  ")]],
  ["conflict", [edit("c", "work", "1")]],
  ["cycle", [edit("a", "Work", "child")]],
  ["cycle", [edit("a", "Work", "child"), edit("child", "Child", "2")]],
  ["cycle", [edit("a", "Work", "b"), edit("b", "Play", "a")]],
  ["cycle", [edit("a", "Work", "a")]],
] as const)("rejects %s changes before the first native write (%j)", async (error, edits) => {
  const { folders, move, update } = setup();
  expect(planFolders(folders, edits)).toEqual({ changes: [], error });
  await expect(applyFolders(folders, edits)).rejects.toMatchObject({ code: error });
  expect(move).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it("permits existing duplicate siblings, simultaneous name swaps and naming an empty folder", async () => {
  const { folders, tree, a, b, d } = setup();
  expect(folders.filter(editable).map((f) => f.id)).toEqual(["a", "child", "b", "c", "d"]);
  const undo = await applyFolders(folders, [
    edit("a", "Play"),
    edit("b", "Work"),
    edit("d", "Ideas", "2"),
  ]);
  expect([a.title, b.title, d.title]).toEqual(["Play", "Work", "Ideas"]);
  await undoFolders(undo);
  expect([a.title, b.title, d.title]).toEqual(["Work", "Play", ""]);
  b.title = "Work";
  expect(planFolders(projectTree(tree).folders, [edit("d", "Ideas", "2")]).error).toBeUndefined();
});

it("restores the exact original mixed sibling order and all bookmark identities on Undo", async () => {
  const { folders, tree, c, other } = setup();
  const original = structuredClone(tree);
  const undo = await applyFolders(folders, [
    edit("a", "Work", "c"),
    edit("b", "Play", "c"),
    edit("c", "Read later", "1"),
  ]);
  expect(c.children?.map((n) => n.id)).toEqual(["saved", "a", "b"]);
  expect(other.children?.map((n) => n.id)).toEqual(["d"]);
  await undoFolders(undo);
  expect(tree).toEqual(original);
  await expect(undoFolders(undo)).rejects.toMatchObject({ code: "stale" });
});

it("refuses changed native parents and ancestors, even with matching leaf names", async () => {
  const { folders, other, move, update } = setup();
  other.title = "Changed";
  await expect(applyFolders(folders, [edit("a", "Projects", "c")])).rejects.toMatchObject({
    code: "stale",
  });
  expect(move).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it("refuses concurrent bookmark work and a pending bookmark move undo", async () => {
  const { folders, session, move } = setup();
  const run = () => applyFolders(folders, [edit("a", "Work", "c")]);
  await withBookmarkOperation(async () => {
    await expect(run()).rejects.toThrow("still finishing");
  });
  session.get.mockResolvedValueOnce({
    "bm-tidy-undo": {
      expiresAt: Date.now() + 10000,
      value: {
        at: 0,
        entries: [
          {
            bookmarkId: "saved",
            parentId: "1",
            index: 1,
            folderName: "Inbox",
            keys: [],
            before: [],
          },
        ],
      },
    },
  });
  await expect(run()).rejects.toMatchObject({ code: "pending" });
  expect(move).not.toHaveBeenCalled();
});

it("rechecks the next destination before writing and rolls back an earlier edit safely", async () => {
  const { folders, a, other, move, update } = setup();
  update.mockImplementationOnce(async (id, { title }) => {
    a.title = title;
    other.title = "Concurrent edit";
    return { ...a, id };
  });
  await expect(
    applyFolders(folders, [edit("a", "Projects"), edit("b", "Play", "c")]),
  ).rejects.toMatchObject({ code: "stale" });
  expect(a.title).toBe("Work");
  expect(other.title).toBe("Concurrent edit");
  expect(move).not.toHaveBeenCalled();
});

it("rolls back a partial batch without overwriting simultaneous manual edits", async () => {
  const { folders, a, move } = setup();
  const run = () => applyFolders(folders, [edit("a", "Projects"), edit("b", "Play", "c")]);
  move.mockRejectedValueOnce(new Error("Native move failed"));
  await expect(run()).rejects.toMatchObject({ code: "failed" });
  expect(a.title).toBe("Work");
  move.mockImplementationOnce(async () => {
    a.title = "My manual title";
    throw new Error("Moved elsewhere");
  });
  await expect(run()).rejects.toMatchObject({ code: "rollback-incomplete" });
  expect(a.title).toBe("My manual title");
});

it("checks all destinations before undo, rolls back a failed Undo and allows retry", async () => {
  const { folders, tree, a, update, move } = setup();
  const before = structuredClone(tree);
  const undo = await applyFolders(folders, [edit("a", "Projects"), edit("b", "Play", "c")]);
  const after = structuredClone(tree);
  a.title = "Manual";
  move.mockClear();
  await expect(undoFolders(undo)).rejects.toMatchObject({ code: "stale" });
  expect(move).not.toHaveBeenCalled();
  a.title = "Projects";
  update.mockRejectedValueOnce(new Error("Locked"));
  await expect(undoFolders(undo)).rejects.toMatchObject({ code: "failed" });
  expect(tree).toEqual(after);
  await undoFolders(undo);
  expect(tree).toEqual(before);
});

it("refuses an Undo if a descendant was renamed after its path was reviewed", async () => {
  const { folders, child, update } = setup();
  const receipt = await applyFolders(folders, [edit("a", "Projects")]);
  child.title = "My update";
  await expect(undoFolders(receipt)).rejects.toMatchObject({ code: "stale" });
  expect(update).toHaveBeenCalledOnce();
});

it.each(["bookmark", "folder", "replacement"] as const)(
  "refuses Undo if a descendant gained an unreviewed %s",
  async (change) => {
    const { folders, child, move } = setup();
    const receipt = await applyFolders(folders, [edit("a", "Work", "c")]);
    const added = change === "folder" ? folder("new", "New folder") : link("new");
    added.parentId = child.id;
    if (change === "replacement") child.children!.splice(0, 1, added);
    else child.children!.push(added);
    await expect(undoFolders(receipt)).rejects.toMatchObject({ code: "stale" });
    expect(move).toHaveBeenCalledOnce();
    expect(child.children).toContain(added);
  },
);

it("does not use a mutated caller snapshot to authorize a changed destination", async () => {
  const { folders, other, move } = setup();
  const result = applyFolders(folders, [edit("a", "Work", "c")]);
  other.title = "Renamed";
  for (const f of folders) {
    if (f.id === other.id) f.name = other.title;
    f.path = f.path.replace("Other", "Renamed");
  }
  await expect(result).rejects.toMatchObject({ code: "stale" });
  expect(move).not.toHaveBeenCalled();
});

it("preserves a blank native name on a move, including when the editor supplies an empty name", async () => {
  const { folders, d, update } = setup();
  const receipt = await applyFolders(folders, [edit("d", "", "1")]);
  expect(d.parentId).toBe("1");
  await undoFolders(receipt);
  expect(d.parentId).toBe("2");
  expect(d.title).toBe("");
  expect(update).not.toHaveBeenCalled();
});
