import { afterEach, expect, it, vi } from "vitest";
import { getManagerData } from "../src/lib/bookmarks/manager";
import { applyCleanup, finishCleanup } from "../src/bookmarks-local/folders/cleanup-apply";

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const parent = { id: "1", title: "Other bookmarks", parentId: "0", index: 0 };
  const shelf = { id: "s", title: "Shelf", parentId: "1", index: 0 };
  const data: chrome.bookmarks.BookmarkTreeNode[] = [
    { ...parent, syncing: false },
    { ...shelf, syncing: false },
  ];
  const subtree = (node: chrome.bookmarks.BookmarkTreeNode): chrome.bookmarks.BookmarkTreeNode => ({
    ...node,
    children: data.filter((item) => item.parentId === node.id).map(subtree),
  });
  const storage: Record<string, unknown> = {};
  const move = vi.fn(async (id: string, opts: { parentId: string }) => {
    const row = data.find((r) => r.id === id)!;
    row.parentId = opts.parentId;
    return row;
  });
  const create = vi.fn(async (opts: { title: string; parentId: string; index: number }) => {
    const row = { ...opts, syncing: false, id: "restored" + data.length };
    data.push(row);
    return row;
  });
  const remove = vi.fn(async (id: string) => {
    data.splice(
      data.findIndex((r) => r.id === id),
      1,
    );
  });
  vi.stubGlobal("navigator", {
    locks: {
      request: async (_key: string, arg: unknown, cb?: (lock: object) => unknown) => {
        if (typeof arg === "function") return arg({});
        return cb!({});
      },
    },
  });
  vi.stubGlobal("chrome", {
    bookmarks: {
      getTree: async () => [subtree({ id: "0", title: "", syncing: false })],
      get: async (id: string) => data.filter((n) => n.id === id),
      getChildren: async (id: string) => data.filter((n) => n.parentId === id),
      move,
      create,
      remove,
    },
    storage: {
      local: { get: async () => ({ "foldsby.consent.v1": true }) },
      session: {
        get: async () => storage,
        set: async (obj: object) => Object.assign(storage, obj),
        remove: async (key: string) => {
          delete storage[key];
        },
      },
    },
  });
  return { data, move, create, remove };
}
async function review() {
  return { ...(await getManagerData()), contexts: new Map<string, string>() };
}
it("on a refused native deletion, rollback must not duplicate an existing folder", async () => {
  const { data, remove } = setup();
  remove.mockRejectedValueOnce(new Error("Chrome refused deletion"));
  await expect(applyCleanup([{ type: "remove", id: "s" }], await review())).rejects.toThrow(
    "Chrome refused deletion",
  );
  expect(data.filter((r) => r.title === "Shelf")).toHaveLength(1);
});
it("does not move a user bookmark out of its newer folder during cleanup Undo", async () => {
  const { data, move } = setup();
  data.push(
    {
      id: "b",
      title: "Bookmark",
      syncing: false,
      url: "https://example.test",
      parentId: "s",
      index: 0,
    },
    { id: "y", title: "New choice", syncing: false, parentId: "1", index: 1 },
  );
  const receipt = await applyCleanup(
    [
      { type: "move", id: "b", parentId: "1" },
      { type: "remove", id: "s" },
    ],
    await review(),
  );
  await move("b", { parentId: "y" });
  await expect(finishCleanup(receipt, true)).rejects.toThrow("stale");
  expect(data.some((r) => r.title === "Shelf")).toBe(false);
  expect(data.find((row) => row.id === "b")?.parentId).toEqual("y");
});

it("rechecks a stale title and never proceeds on an old approval", async () => {
  const { data, remove } = setup();
  const before = await review();
  data[1]!.title = "New title";
  await expect(applyCleanup([{ type: "remove", id: "s" }], before)).rejects.toThrow("stale");
  expect(remove).not.toHaveBeenCalled();
});
it("lets users keep one batch and refuses another tab's stale Undo", async () => {
  const { data } = setup();
  const receipt = await applyCleanup([{ type: "remove", id: "s" }], await review());
  await finishCleanup(receipt, false);
  await expect(finishCleanup(receipt, true)).rejects.toThrow("stale");
  expect(data).toHaveLength(1);
});
it("restores a deleted folder when saving a receipt fails", async () => {
  const { data } = setup();
  vi.spyOn(chrome.storage.session, "set").mockRejectedValueOnce(new Error("quota"));
  await expect(applyCleanup([{ type: "remove", id: "s" }], await review())).rejects.toThrow(
    "quota",
  );
  expect(data.map((r) => r.title)).toEqual(["Other bookmarks", "Shelf"]);
});

it("restores multiple same-name folders beside the original sibling", async () => {
  const { data } = setup();
  data.push({ ...data[1]!, id: "second", index: 1 }, { ...data[1]!, id: "third", index: 2 });
  const receipt = await applyCleanup(
    [
      { type: "remove", id: "s" },
      { type: "remove", id: "second" },
    ],
    await review(),
  );
  await finishCleanup(receipt, true);
  expect(data.filter((n) => n.title === "Shelf")).toHaveLength(3);
  expect(data.some((n) => n.id === "third")).toBe(true);
});

it("refuses a newly conflicting name before partially restoring a batch", async () => {
  const { data, create } = setup();
  data.push({ ...data[1]!, title: "Different", id: "second", index: 1 });
  const receipt = await applyCleanup(
    [
      { type: "remove", id: "s" },
      { type: "remove", id: "second" },
    ],
    await review(),
  );
  data.push({ id: "user", parentId: "1", title: "Shelf", syncing: false });
  await expect(finishCleanup(receipt, true)).rejects.toThrow("stale");
  expect(create).not.toHaveBeenCalled();
});
